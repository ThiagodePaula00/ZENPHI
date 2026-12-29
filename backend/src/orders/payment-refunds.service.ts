import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { UnrecoverableError } from 'bullmq';
import { hostname } from 'node:os';
import { DataSource, type EntityManager } from 'typeorm';

import { logEvent } from '../common/logging.js';
import { returningRows } from '../common/query.js';
import type { PaymentProvider, PaymentRefundStatus } from '../database/enums.js';
import {
  PAYMENT_GATEWAY,
  PaymentGatewayError,
  type PaymentGateway,
} from './payment.gateway.js';
import { PaymentRefundsQueue } from './payment-refunds.queue.js';

export const DEFAULT_REFUND_MAX_ATTEMPTS = 8;
export const DEFAULT_STALE_LOCK_MS = 2 * 60 * 1000;
const BASE_BACKOFF_MS = 30_000;
const MAX_BACKOFF_MS = 30 * 60 * 1000;

export type PaymentRefundRow = {
  id: string;
  orderId: string;
  paymentId: string;
  provider: PaymentProvider;
  providerPaymentId: string;
  amountCents: number;
  reason: string;
  idempotencyKey: string;
  status: PaymentRefundStatus;
  attempts: number;
  maxAttempts: number;
};

export function refundBackoffMs(attempts: number): number {
  const exponent = Math.max(0, attempts - 1);
  return Math.min(BASE_BACKOFF_MS * 2 ** exponent, MAX_BACKOFF_MS);
}

export function latePaymentRefundKey(paymentId: string): string {
  return `late-payment-${paymentId}`;
}

function defaultWorkerId(): string {
  return `${hostname()}:${process.pid}`;
}

function safeErrorInfo(error: unknown): {
  kind: 'transient' | 'permanent' | 'ambiguous';
  code: string;
  message: string;
} {
  if (error instanceof PaymentGatewayError) {
    return {
      kind: error.kind,
      code: error.code.slice(0, 64),
      message: error.message.slice(0, 240),
    };
  }

  const name = error instanceof Error ? error.name : 'error';

  return {
    kind: 'ambiguous',
    code: name.slice(0, 64),
    message: 'Falha inesperada ao processar o estorno.',
  };
}

/**
 * Persistent outbox service for late-payment refunds.
 *
 * Rows are created atomically inside the same PostgreSQL transaction that
 * records a late `succeeded` payment. BullMQ is used for asynchronous
 * execution and retries, while `recoverAndDispatchPending()` ensures rows
 * survive Redis outages or process crashes before enqueueing.
 */
@Injectable()
export class PaymentRefundsService {
  private readonly logger = new Logger(PaymentRefundsService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
    private readonly queue: PaymentRefundsQueue,
  ) {}

  /**
   * Inserts a late-payment refund operation inside an active DB transaction.
   * Idempotent per `(payment_id, reason)`.
   */
  async recordLatePaymentRefund(
    manager: EntityManager,
    input: {
      orderId: string;
      paymentId: string;
      provider: PaymentProvider;
      providerPaymentId: string;
      amountCents: number;
    },
  ): Promise<string | null> {
    const idempotencyKey = latePaymentRefundKey(input.paymentId);
    const inserted = returningRows<{ id: string }>(
      await manager.query(
        `INSERT INTO payment_refunds (
           order_id, payment_id, provider, provider_payment_id,
           amount_cents, reason, idempotency_key, status, max_attempts
         )
         VALUES ($1, $2, $3, $4, $5, 'late_payment', $6, 'pending', $7)
         ON CONFLICT (payment_id, reason) DO NOTHING
         RETURNING id`,
        [
          input.orderId,
          input.paymentId,
          input.provider,
          input.providerPaymentId,
          input.amountCents,
          idempotencyKey,
          DEFAULT_REFUND_MAX_ATTEMPTS,
        ],
      ),
    );

    if (inserted[0]?.id) return inserted[0].id;

    const existing = (await manager.query(
      `SELECT id FROM payment_refunds
        WHERE payment_id = $1 AND reason = 'late_payment'`,
      [input.paymentId],
    )) as { id: string }[];

    return existing[0]?.id ?? null;
  }

  /**
   * Best-effort immediate publish to BullMQ after the DB transaction commits.
   * Failures are safe: the outbox row remains `pending` with
   * `job_enqueued_at IS NULL` and is picked up by `recoverAndDispatchPending()`.
   */
  async tryEnqueue(refundId: string): Promise<boolean> {
    try {
      await this.queue.enqueue(refundId);
      await this.dataSource.query(
        `UPDATE payment_refunds
            SET job_enqueued_at = now(), updated_at = now()
          WHERE id = $1`,
        [refundId],
      );
      return true;
    } catch (error) {
      logEvent('warn', 'payment_refund_enqueue_failed', {
        refundId,
        error: error instanceof Error ? error.name : 'error',
      });
      return false;
    }
  }

  /**
   * Claims and executes a refund operation. Safe under concurrent workers:
   * only one instance can transition a row from `pending` (or expired lock)
   * to `processing`.
   */
  async processRefund(
    refundId: string,
    options?: { workerId?: string; staleLockMs?: number },
  ): Promise<'succeeded' | 'skipped' | 'retrying' | 'failed'> {
    const workerId = (options?.workerId ?? defaultWorkerId()).slice(0, 120);
    const staleLockMs = options?.staleLockMs ?? DEFAULT_STALE_LOCK_MS;

    const claimed = returningRows<PaymentRefundRow>(
      await this.dataSource.query(
        `UPDATE payment_refunds
            SET status = 'processing',
                locked_at = now(),
                locked_by = $2,
                attempts = attempts + 1,
                updated_at = now()
          WHERE id = $1
            AND (
              status = 'pending'
              OR (status = 'processing' AND locked_at < now() - ($3::double precision * interval '1 millisecond'))
            )
          RETURNING
            id,
            order_id AS "orderId",
            payment_id AS "paymentId",
            provider,
            provider_payment_id AS "providerPaymentId",
            amount_cents AS "amountCents",
            reason,
            idempotency_key AS "idempotencyKey",
            status,
            attempts,
            max_attempts AS "maxAttempts"`,
        [refundId, workerId, staleLockMs],
      ),
    );

    const refund = claimed[0];

    if (!refund) return 'skipped';

    try {
      let providerRefundId: string | null = null;

      if (refund.provider !== 'simulated') {
        const result = await this.gateway.refund({
          providerPaymentId: refund.providerPaymentId,
          amountCents: refund.amountCents,
          idempotencyKey: refund.idempotencyKey,
        });
        providerRefundId = result?.providerRefundId ?? null;
      }

      await this.dataSource.transaction(async (manager) => {
        await manager.query(
          `UPDATE payment_refunds
              SET status = 'succeeded',
                  provider_refund_id = COALESCE($2, provider_refund_id),
                  succeeded_at = now(),
                  locked_at = NULL,
                  locked_by = NULL,
                  last_error_code = NULL,
                  last_error_message = NULL,
                  updated_at = now()
            WHERE id = $1`,
          [refund.id, providerRefundId],
        );
        await manager.query(
          `UPDATE payments
              SET status = 'refunded', updated_at = now()
            WHERE id = $1 AND status <> 'refunded'`,
          [refund.paymentId],
        );
      });

      logEvent('warn', 'late_payment_refunded', {
        orderId: refund.orderId,
        paymentId: refund.paymentId,
        refundId: refund.id,
        attempts: refund.attempts,
      });

      return 'succeeded';
    } catch (error) {
      const info = safeErrorInfo(error);
      const exhausted = refund.attempts >= refund.maxAttempts;

      if (info.kind === 'permanent' || exhausted) {
        await this.dataSource.query(
          `UPDATE payment_refunds
              SET status = 'failed',
                  failed_at = now(),
                  locked_at = NULL,
                  locked_by = NULL,
                  last_error_code = $2,
                  last_error_message = $3,
                  updated_at = now()
            WHERE id = $1`,
          [refund.id, info.code, info.message],
        );

        logEvent('error', 'payment_refund_permanently_failed', {
          orderId: refund.orderId,
          paymentId: refund.paymentId,
          refundId: refund.id,
          attempts: refund.attempts,
          errorCode: info.code,
          kind: info.kind,
        });

        throw new UnrecoverableError(
          `Payment refund failed permanently: ${info.code}`,
        );
      }

      const backoffMs = refundBackoffMs(refund.attempts);

      await this.dataSource.query(
        `UPDATE payment_refunds
            SET status = 'pending',
                locked_at = NULL,
                locked_by = NULL,
                next_attempt_at = now() + ($2::double precision * interval '1 millisecond'),
                last_error_code = $3,
                last_error_message = $4,
                updated_at = now()
          WHERE id = $1`,
        [refund.id, backoffMs, info.code, info.message],
      );

      logEvent('error', 'late_payment_refund_failed', {
        orderId: refund.orderId,
        paymentId: refund.paymentId,
        refundId: refund.id,
        attempts: refund.attempts,
        errorCode: info.code,
        kind: info.kind,
        nextAttemptInMs: backoffMs,
      });

      this.logger.warn(
        `Payment refund scheduled for retry: refundId=${refund.id} attempt=${refund.attempts}/${refund.maxAttempts} code=${info.code}`,
      );

      throw error;
    }
  }

  /**
   * Outbox recovery sweep:
   * 1. Releases stale `processing` locks left behind by crashed workers.
   * 2. Enqueues due `pending` refund operations into BullMQ.
   */
  async recoverAndDispatchPending(options?: {
    batchSize?: number;
    staleLockMs?: number;
  }): Promise<{ recoveredLocks: number; enqueued: number }> {
    const batchSize = options?.batchSize ?? 25;
    const staleLockMs = options?.staleLockMs ?? DEFAULT_STALE_LOCK_MS;

    const failedStale = returningRows<{ id: string }>(
      await this.dataSource.query(
        `UPDATE payment_refunds
            SET status = 'failed',
                failed_at = now(),
                locked_at = NULL,
                locked_by = NULL,
                last_error_code = COALESCE(last_error_code, 'worker_lock_expired'),
                last_error_message = COALESCE(last_error_message, 'Limite de tentativas excedido após queda do worker.'),
                updated_at = now()
          WHERE status = 'processing'
            AND locked_at < now() - ($1::double precision * interval '1 millisecond')
            AND attempts >= max_attempts
          RETURNING id`,
        [staleLockMs],
      ),
    );

    const resetStale = returningRows<{ id: string }>(
      await this.dataSource.query(
        `UPDATE payment_refunds
            SET status = 'pending',
                locked_at = NULL,
                locked_by = NULL,
                next_attempt_at = now(),
                last_error_code = COALESCE(last_error_code, 'worker_lock_expired'),
                last_error_message = COALESCE(last_error_message, 'Worker interrompido durante o processamento.'),
                updated_at = now()
          WHERE status = 'processing'
            AND locked_at < now() - ($1::double precision * interval '1 millisecond')
            AND attempts < max_attempts
          RETURNING id`,
        [staleLockMs],
      ),
    );

    const pending = (await this.dataSource.query(
      `SELECT id
         FROM payment_refunds
        WHERE status = 'pending'
          AND next_attempt_at <= now()
        ORDER BY next_attempt_at ASC, created_at ASC
        LIMIT $1`,
      [batchSize],
    )) as { id: string }[];

    let enqueued = 0;

    for (const row of pending) {
      const ok = await this.tryEnqueue(row.id);
      if (ok) enqueued += 1;
    }

    return {
      recoveredLocks: failedStale.length + resetStale.length,
      enqueued,
    };
  }
}

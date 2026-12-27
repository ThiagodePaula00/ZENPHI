import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';

import { logEvent } from '../common/logging.js';
import { EmailQueue } from '../email/email.queue.js';
import { NewsletterService } from '../promotions/newsletter.service.js';
import type {
  OrderStatus,
  PaymentMethod,
  PaymentProvider,
  PaymentStatus,
} from '../database/enums.js';
import { OrdersGateway } from './orders.gateway.js';
import { enqueueOrderEmail } from './order-email.js';
import {
  PAYMENT_GATEWAY,
  type CardInput,
  type CreateChargeResult,
  type PaymentGateway,
  type ProviderPaymentStatus,
  type VerifyWebhookInput,
} from './payment.gateway.js';

type ApplyInput = {
  orderId: string;
  paymentId: string;
  provider: PaymentProvider;
  providerPaymentId: string;
  status: ProviderPaymentStatus;
  actionType: string | null;
  actionCode: string | null;
  cardLast4: string | null;
  failureCode: string | null;
  failureMessage: string | null;
  event: { id: string; type: string } | null;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ApplyOutcome =
  | { kind: 'already_processed' }
  | { kind: 'missing' }
  | {
      kind: 'applied';
      refundNeeded: boolean;
      providerPaymentId: string;
      amountCents: number;
      userId: string;
      newlyPaid: boolean;
      releasedProductIds: string[];
    };

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
    private readonly events: OrdersGateway,
    private readonly emailQueue: EmailQueue,
    private readonly newsletter: NewsletterService,
  ) {}

  get providerName(): PaymentProvider {
    return this.gateway.name;
  }

  /**
   * Starts a charge for an existing pending payment row. A gateway failure
   * marks the payment and order as failed and releases the stock reservation,
   * so the user can retry with a new payment.
   */
  async dispatch(
    order: { id: string; code: string },
    payment: { id: string; amountCents: number },
    input: {
      method: PaymentMethod;
      card?: CardInput;
      payerEmail: string;
      payerName: string;
    },
  ): Promise<CreateChargeResult> {
    let result: CreateChargeResult;

    try {
      result = await this.gateway.createCharge({
        orderId: order.id,
        orderCode: order.code,
        amountCents: payment.amountCents,
        method: input.method,
        idempotencyKey: payment.id,
        payerEmail: input.payerEmail,
        payerName: input.payerName,
        card: input.card,
      });
    } catch (error) {
      await this.markDispatchFailure(order.id, payment.id);
      logEvent('error', 'payment_dispatch_failed', {
        orderId: order.id,
        paymentId: payment.id,
        error: error instanceof Error ? error.name : 'error',
      });

      if (error instanceof HttpException) throw error;

      throw new HttpException(
        'Não foi possível iniciar o pagamento agora. Tente novamente.',
        HttpStatus.BAD_GATEWAY,
      );
    }

    await this.apply({
      orderId: order.id,
      paymentId: payment.id,
      provider: this.gateway.name,
      providerPaymentId: result.providerPaymentId,
      status: result.status,
      actionType: result.actionType ?? null,
      actionCode: result.actionCode ?? null,
      cardLast4: result.cardLast4 ?? null,
      failureCode: result.failureCode ?? null,
      failureMessage: result.failureMessage ?? null,
      event: null,
    });

    return result;
  }

  /**
   * Applies a provider status inside one transaction with row locks. A
   * succeeded payment consumes the stock reservation; a failed one releases it
   * and marks the order as failed. Replays never downgrade a paid payment.
   */
  async apply(input: ApplyInput): Promise<ApplyOutcome> {
    const outcome = await this.dataSource.transaction<ApplyOutcome>(
      async (manager) => {
        if (input.event) {
          const inserted = (await manager.query(
            `INSERT INTO payment_events (provider, event_id, type, payload)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (provider, event_id) DO NOTHING
             RETURNING id`,
            [
              input.provider,
              input.event.id,
              input.event.type,
              JSON.stringify({
                paymentId: input.providerPaymentId,
                status: input.status,
              }),
            ],
          )) as unknown[];

          if (inserted.length === 0) return { kind: 'already_processed' };
        }

        const orderRows = (await manager.query(
          `SELECT id, status, user_id AS "userId" FROM orders WHERE id = $1 FOR UPDATE`,
          [input.orderId],
        )) as { id: string; status: OrderStatus; userId: string }[];
        const order = orderRows[0];

        if (!order) return { kind: 'missing' };

        const paymentRows = (await manager.query(
          `SELECT id, status, amount_cents AS "amountCents"
             FROM payments WHERE id = $1 AND order_id = $2 FOR UPDATE`,
          [input.paymentId, input.orderId],
        )) as { id: string; status: PaymentStatus; amountCents: number }[];
        const payment = paymentRows[0];

        if (!payment) return { kind: 'missing' };

        const currentStatus = payment.status;
        let nextStatus: PaymentStatus = currentStatus;

        if (input.status === 'refunded') {
          nextStatus = 'refunded';
        } else if (currentStatus === 'succeeded' || currentStatus === 'refunded') {
          // Late or replayed events never downgrade an approved payment.
          nextStatus = currentStatus;
        } else if (input.status === 'succeeded') {
          nextStatus = 'succeeded';
        } else if (input.status === 'failed') {
          nextStatus = 'failed';
        } else if (input.status === 'canceled' && currentStatus === 'pending') {
          nextStatus = 'canceled';
        } else if (input.status === 'pending' && currentStatus !== 'failed') {
          nextStatus = 'pending';
        }

        const applyFailure =
          input.status === 'failed' && nextStatus === 'failed';
        const clearFailure = nextStatus === 'succeeded';
        const failureCode = applyFailure
          ? (input.failureCode ?? 'payment_failed')
          : null;
        const failureMessage = applyFailure
          ? (input.failureMessage ?? 'Pagamento recusado.')
          : null;

        await manager.query(
          `UPDATE payments
              SET provider_payment_id = COALESCE($2, provider_payment_id),
                  status = $3,
                  action_type = COALESCE($4, action_type),
                  action_code = COALESCE($5, action_code),
                  card_last4 = COALESCE($6, card_last4),
                  failure_code = CASE WHEN $9 THEN $7 WHEN $10 THEN NULL ELSE failure_code END,
                  failure_message = CASE WHEN $9 THEN $8 WHEN $10 THEN NULL ELSE failure_message END,
                  updated_at = now()
            WHERE id = $1`,
          [
            payment.id,
            input.providerPaymentId,
            nextStatus,
            input.actionType,
            input.actionCode,
            input.cardLast4,
            failureCode,
            failureMessage,
            applyFailure,
            clearFailure,
          ],
        );

        let refundNeeded = false;
        let newlyPaid = false;
        let releasedProductIds: string[] = [];

        if (input.status === 'succeeded' && nextStatus === 'succeeded') {
          if (order.status === 'pending_payment' || order.status === 'payment_failed') {
            newlyPaid = true;
            await manager.query(
              `UPDATE orders
                  SET status = 'paid', paid_at = now(), updated_at = now()
                WHERE id = $1`,
              [order.id],
            );
            await manager.query(
              `UPDATE stock_reservations
                  SET consumed_at = now()
                WHERE order_id = $1 AND released_at IS NULL AND consumed_at IS NULL`,
              [order.id],
            );
            await manager.query(
              `INSERT INTO order_status_events (order_id, status) VALUES ($1, 'paid')`,
              [order.id],
            );
          } else if (order.status === 'canceled' || order.status === 'expired') {
            // Money arrived after the order was closed: refund it.
            refundNeeded = true;
          }
        } else if (
          input.status === 'failed' &&
          nextStatus === 'failed' &&
          order.status === 'pending_payment'
        ) {
          releasedProductIds = await this.productIdsForOrder(manager, order.id);
          await manager.query(
            `UPDATE orders SET status = 'payment_failed', updated_at = now() WHERE id = $1`,
            [order.id],
          );
          await this.releaseReservations(manager, order.id);
          await manager.query(
            `INSERT INTO order_status_events (order_id, status) VALUES ($1, 'payment_failed')`,
            [order.id],
          );
        }

        if (input.event) {
          await manager.query(
            `UPDATE payment_events SET processed_at = now()
              WHERE provider = $1 AND event_id = $2`,
            [input.provider, input.event.id],
          );
        }

        return {
          kind: 'applied',
          refundNeeded,
          providerPaymentId: input.providerPaymentId,
          amountCents: payment.amountCents,
          userId: order.userId,
          newlyPaid,
          releasedProductIds,
        };
      },
    );

    if (outcome.kind === 'applied' && outcome.refundNeeded) {
      await this.refundLatePayment(input, outcome.providerPaymentId, outcome.amountCents);
    }

    if (outcome.kind === 'applied') {
      this.events.emitOrderUpdated(input.orderId, outcome.userId);

      if (outcome.releasedProductIds.length > 0) {
        await this.notifyRestockedProducts(outcome.releasedProductIds);
      }

      if (outcome.newlyPaid) {
        await enqueueOrderEmail(this.emailQueue, 'order-paid', input.orderId);
      }
    }

    return outcome;
  }

  private async refundLatePayment(
    input: ApplyInput,
    providerPaymentId: string,
    amountCents: number,
  ): Promise<void> {
    try {
      if (input.provider !== 'simulated') {
        await this.gateway.refund({
          providerPaymentId,
          amountCents,
          idempotencyKey: `late-${input.orderId}`,
        });
      }

      await this.dataSource.query(
        `UPDATE payments SET status = 'refunded', updated_at = now() WHERE id = $1`,
        [input.paymentId],
      );
      logEvent('warn', 'late_payment_refunded', {
        orderId: input.orderId,
        paymentId: input.paymentId,
      });
    } catch (error) {
      logEvent('error', 'late_payment_refund_failed', {
        orderId: input.orderId,
        paymentId: input.paymentId,
        error: error instanceof Error ? error.name : 'error',
      });
    }
  }

  /** Simulated provider: the user confirms a pending Pix/boleto on the order page. */
  async confirmSimulated(
    userId: string,
    orderId: string,
    paymentId: string,
  ): Promise<void> {
    if (this.gateway.name !== 'simulated') {
      throw new NotFoundException('Recurso não encontrado.');
    }

    const rows = (await this.dataSource.query(
      `SELECT p.id, p.status, p.provider_payment_id AS "providerPaymentId"
         FROM payments p
         JOIN orders o ON o.id = p.order_id
        WHERE p.id = $1 AND p.order_id = $2 AND o.user_id = $3
          AND p.provider = 'simulated'`,
      [paymentId, orderId, userId],
    )) as { id: string; status: PaymentStatus; providerPaymentId: string | null }[];
    const payment = rows[0];

    if (!payment) throw new NotFoundException('Pagamento não encontrado.');
    if (payment.status === 'succeeded') return;
    if (payment.status !== 'pending') {
      throw new ConflictException('Este pagamento não está pendente.');
    }

    await this.apply({
      orderId,
      paymentId,
      provider: 'simulated',
      providerPaymentId: payment.providerPaymentId ?? `sim_${paymentId}`,
      status: 'succeeded',
      actionType: null,
      actionCode: null,
      cardLast4: null,
      failureCode: null,
      failureMessage: null,
      event: {
        id: `sim:${paymentId}:succeeded`,
        type: 'simulated.confirmed',
      },
    });
  }

  /**
   * Mercado Pago webhook. The signature is checked first, then the real
   * payment is fetched from the API. Amount and external reference must match
   * the local order. Repeated notifications are ignored by the event log.
   */
  async handleMercadoPagoWebhook(
    input: VerifyWebhookInput,
  ): Promise<{ received: true }> {
    if (this.gateway.name !== 'mercadopago') {
      throw new NotFoundException('Recurso não encontrado.');
    }

    if (!this.gateway.verifyWebhook(input)) {
      logEvent('warn', 'payment_webhook_invalid_signature', {
        provider: 'mercadopago',
      });
      throw new UnauthorizedException('Assinatura inválida.');
    }

    let body: Record<string, unknown>;

    try {
      const parsed: unknown = JSON.parse(input.rawBody.toString('utf8'));
      body =
        parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          ? (parsed as Record<string, unknown>)
          : {};
    } catch {
      throw new BadRequestException('Requisição inválida.');
    }

    const type = typeof body.type === 'string' ? body.type : null;
    const action = typeof body.action === 'string' ? body.action : null;
    const isPaymentEvent =
      type === 'payment' || (action !== null && action.startsWith('payment.'));

    if (!isPaymentEvent) return { received: true };

    const data = body.data;
    const bodyId =
      data && typeof data === 'object' && !Array.isArray(data)
        ? (data as Record<string, unknown>).id
        : undefined;
    const queryId = input.query['data.id'];
    const rawId =
      typeof queryId === 'string' && queryId !== '' ? queryId : bodyId;

    if (typeof rawId !== 'string' && typeof rawId !== 'number') {
      return { received: true };
    }

    const remote = await this.gateway.getPayment(String(rawId));

    if (!remote) {
      logEvent('warn', 'payment_webhook_unknown_payment', {
        provider: 'mercadopago',
      });
      return { received: true };
    }

    const orderId = remote.externalReference;

    if (!orderId) {
      logEvent('warn', 'payment_webhook_without_reference', {
        provider: 'mercadopago',
      });
      return { received: true };
    }

    if (!UUID_PATTERN.test(orderId)) {
      logEvent('warn', 'payment_webhook_invalid_reference', {
        provider: 'mercadopago',
      });
      return { received: true };
    }

    const rows = (await this.dataSource.query(
      `SELECT p.id, p.order_id AS "orderId", p.amount_cents AS "amountCents"
         FROM payments p
         JOIN orders o ON o.id = p.order_id
        WHERE o.id = $1 AND p.provider = 'mercadopago'
        ORDER BY (p.provider_payment_id = $2) DESC, p.created_at DESC
        LIMIT 1`,
      [orderId, remote.providerPaymentId],
    )) as { id: string; orderId: string; amountCents: number }[];
    const local = rows[0];

    if (!local) {
      logEvent('warn', 'payment_webhook_unmatched_payment', {
        provider: 'mercadopago',
      });
      return { received: true };
    }

    if (remote.amountCents !== local.amountCents) {
      logEvent('error', 'payment_webhook_amount_mismatch', {
        provider: 'mercadopago',
        orderId: local.orderId,
        paymentId: local.id,
      });
      return { received: true };
    }

    await this.apply({
      orderId: local.orderId,
      paymentId: local.id,
      provider: 'mercadopago',
      providerPaymentId: remote.providerPaymentId,
      status: remote.status,
      actionType: null,
      actionCode: null,
      cardLast4: null,
      failureCode: remote.failureCode,
      failureMessage: remote.failureMessage,
      event: {
        id: `mp:${remote.providerPaymentId}:${remote.status}`,
        type: `payment.${remote.status}`,
      },
    });

    return { received: true };
  }

  /**
   * Refunds a succeeded payment before the order is canceled. The idempotency
   * key is stable per order, so a retry never refunds twice.
   */
  async refundOrderPayment(
    orderId: string,
    provider: string,
    providerPaymentId: string,
    amountCents: number,
  ): Promise<void> {
    if (provider === 'simulated') return;

    try {
      await this.gateway.refund({
        providerPaymentId,
        amountCents,
        idempotencyKey: `refund-${orderId}`,
      });
    } catch (error) {
      logEvent('error', 'payment_refund_failed', {
        orderId,
        error: error instanceof Error ? error.name : 'error',
      });

      if (error instanceof HttpException) throw error;

      throw new HttpException(
        'Não foi possível estornar o pagamento agora. Tente novamente.',
        HttpStatus.BAD_GATEWAY,
      );
    }
  }

  private async markDispatchFailure(
    orderId: string,
    paymentId: string,
  ): Promise<void> {
    const failure = await this.dataSource.transaction(async (manager) => {
      const orders = (await manager.query(
        `SELECT status, user_id AS "userId" FROM orders WHERE id = $1 FOR UPDATE`,
        [orderId],
      )) as { status: OrderStatus; userId: string }[];
      const order = orders[0];

      if (!order) return null;

      await manager.query(
        `UPDATE payments
            SET status = 'failed', failure_code = 'gateway_error',
                failure_message = 'Falha ao iniciar o pagamento.', updated_at = now()
          WHERE id = $1 AND status = 'pending'`,
        [paymentId],
      );

      if (order.status === 'pending_payment') {
        const productIds = await this.productIdsForOrder(manager, orderId);
        await manager.query(
          `UPDATE orders SET status = 'payment_failed', updated_at = now() WHERE id = $1`,
          [orderId],
        );
        await this.releaseReservations(manager, orderId);
        await manager.query(
          `INSERT INTO order_status_events (order_id, status) VALUES ($1, 'payment_failed')`,
          [orderId],
        );
        return { userId: order.userId, productIds };
      }

      return null;
    });

    if (failure) {
      this.events.emitOrderUpdated(orderId, failure.userId);
      await this.notifyRestockedProducts(failure.productIds);
    }
  }

  private async productIdsForOrder(
    manager: EntityManager,
    orderId: string,
  ): Promise<string[]> {
    const rows = (await manager.query(
      `SELECT DISTINCT v.product_id AS "productId"
         FROM stock_reservations r
         JOIN product_variants v ON v.id = r.variant_id
        WHERE r.order_id = $1 AND r.released_at IS NULL`,
      [orderId],
    )) as { productId: string }[];

    return rows.map((row) => row.productId);
  }

  /** Back-in-stock alerts are best effort and never fail the payment update. */
  private async notifyRestockedProducts(productIds: string[]): Promise<void> {
    for (const productId of new Set(productIds)) {
      try {
        await this.newsletter.notifyBackInStock(productId);
      } catch (error) {
        logEvent('warn', 'back_in_stock_notify_failed', {
          productId,
          error: error instanceof Error ? error.name : 'error',
        });
      }
    }
  }

  /** Returns reserved (not consumed) stock to the variants. */
  async releaseReservations(
    manager: EntityManager,
    orderId: string,
  ): Promise<void> {
    await manager.query(
      `UPDATE product_variants v
          SET stock_quantity = v.stock_quantity + r.quantity
         FROM stock_reservations r
        WHERE r.order_id = $1 AND r.variant_id = v.id
          AND r.released_at IS NULL AND r.consumed_at IS NULL`,
      [orderId],
    );
    await manager.query(
      `UPDATE stock_reservations
          SET released_at = now()
        WHERE order_id = $1 AND released_at IS NULL AND consumed_at IS NULL`,
      [orderId],
    );
  }
}

import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';

import { logEvent } from '../common/logging.js';
import { PaymentRefundsService } from './payment-refunds.service.js';

const DEFAULT_SWEEP_INTERVAL_MS = 30_000;

/**
 * Worker-only outbox sweeper that recovers stale `processing` locks and
 * republishes due `pending` payment refund operations to BullMQ.
 */
@Injectable()
export class PaymentRefundsDispatcher implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(private readonly refunds: PaymentRefundsService) {}

  onModuleInit(): void {
    const raw = process.env.PAYMENT_REFUND_SWEEP_INTERVAL_MS;
    const parsed = raw ? Number(raw) : DEFAULT_SWEEP_INTERVAL_MS;
    const intervalMs =
      Number.isInteger(parsed) && parsed > 0
        ? parsed
        : DEFAULT_SWEEP_INTERVAL_MS;

    void this.sweep();
    this.timer = setInterval(() => {
      void this.sweep();
    }, intervalMs);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async sweep(): Promise<void> {
    if (this.running) return;
    this.running = true;

    try {
      const result = await this.refunds.recoverAndDispatchPending();

      if (result.recoveredLocks > 0 || result.enqueued > 0) {
        logEvent('info', 'payment_refunds_outbox_sweep', result);
      }
    } catch (error) {
      logEvent('error', 'payment_refunds_outbox_sweep_failed', {
        error: error instanceof Error ? error.name : 'error',
      });
    } finally {
      this.running = false;
    }
  }
}

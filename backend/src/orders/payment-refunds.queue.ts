import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';

import { isUuid } from '../email/email.jobs.js';
import {
  PAYMENT_REFUND_JOB,
  PAYMENT_REFUND_JOB_OPTIONS,
  RETURNS_QUEUE,
} from '../queue/queue.constants.js';

export function paymentRefundJobId(refundId: string): string {
  return `payment-refund-${refundId}`;
}

/**
 * Enqueues persistent payment refund jobs into the existing `returns` BullMQ
 * queue with a deterministic job id per refund operation.
 */
@Injectable()
export class PaymentRefundsQueue {
  constructor(@InjectQueue(RETURNS_QUEUE) private readonly queue: Queue) {}

  async enqueue(refundId: string, delayMs = 0): Promise<void> {
    if (!isUuid(refundId)) throw new Error('Invalid payment refund id.');

    const jobId = paymentRefundJobId(refundId);
    const existing = await this.queue.getJob(jobId);

    if (existing) {
      const state = await existing.getState();

      if (state === 'failed' || state === 'completed') {
        await existing.remove();
      } else {
        // Already queued, delayed, or active: do not duplicate.
        return;
      }
    }

    await this.queue.add(
      PAYMENT_REFUND_JOB,
      { refundId },
      {
        ...PAYMENT_REFUND_JOB_OPTIONS,
        jobId,
        ...(delayMs > 0 ? { delay: delayMs } : {}),
      },
    );
  }
}

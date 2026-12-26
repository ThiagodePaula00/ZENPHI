import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';

import {
  RETURN_EXPIRE_JOB,
  RETURN_EXPIRE_JOB_OPTIONS,
  RETURN_REFUND_JOB,
  RETURN_REFUND_JOB_OPTIONS,
  RETURNS_QUEUE,
} from '../queue/queue.constants.js';
import { isUuid } from '../email/email.jobs.js';
import { expireDelayMs, expireJobId, refundJobId } from './return-rules.js';

/**
 * Enqueues return jobs with deterministic ids (idempotency keys). Both
 * expiration and refund jobs carry only the return UUID.
 */
@Injectable()
export class ReturnsQueue {
  constructor(@InjectQueue(RETURNS_QUEUE) private readonly queue: Queue) {}

  async scheduleExpiry(returnId: string, deadline: Date | string): Promise<void> {
    if (!isUuid(returnId)) throw new Error('Invalid return id.');

    await this.queue.add(
      RETURN_EXPIRE_JOB,
      { returnId },
      {
        ...RETURN_EXPIRE_JOB_OPTIONS,
        jobId: expireJobId(returnId),
        delay: expireDelayMs(deadline),
      },
    );
  }

  async enqueueRefund(returnId: string): Promise<void> {
    if (!isUuid(returnId)) throw new Error('Invalid return id.');

    const jobId = refundJobId(returnId);
    const existing = await this.queue.getJob(jobId);

    // A retry after `refund_failed` reuses the deterministic job id. Release a
    // finished job first, otherwise BullMQ would silently keep the old one.
    if (existing) {
      const state = await existing.getState();

      if (state === 'failed' || state === 'completed') {
        await existing.remove();
      }
    }

    await this.queue.add(
      RETURN_REFUND_JOB,
      { returnId },
      {
        ...RETURN_REFUND_JOB_OPTIONS,
        jobId,
      },
    );
  }
}

import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';

import { EMAIL_JOB_OPTIONS, EMAIL_QUEUE } from '../queue/queue.constants.js';
import {
  isEmailJobName,
  type EmailJobName,
  validateEmailJobPayload,
} from './email.jobs.js';

export type EnqueueEmailInput = {
  name: EmailJobName;
  /** Internal IDs only (see EMAIL_JOB_PAYLOAD_KEYS). */
  data: Record<string, string>;
  jobId: string;
  /** Delay in milliseconds for scheduled jobs (account deletion). */
  delay?: number;
};

@Injectable()
export class EmailQueue {
  private readonly logger = new Logger(EmailQueue.name);

  constructor(@InjectQueue(EMAIL_QUEUE) private readonly queue: Queue) {}

  async enqueue(input: EnqueueEmailInput): Promise<Job | null> {
    if (!isEmailJobName(input.name)) {
      throw new Error('Unknown email job.');
    }

    if (!validateEmailJobPayload(input.name, input.data)) {
      throw new Error('Invalid email job payload.');
    }

    const job = await this.queue.add(input.name, input.data, {
      ...EMAIL_JOB_OPTIONS,
      jobId: input.jobId,
      ...(input.delay && input.delay > 0 ? { delay: input.delay } : {}),
    });

    this.logger.log(`Email job queued: ${input.name} id=${input.jobId}`);

    return job;
  }

  /** Best-effort removal of a scheduled job (the database stays the source of truth). */
  async remove(jobId: string): Promise<void> {
    try {
      const job = await this.queue.getJob(jobId);

      if (job) await job.remove();
    } catch (error) {
      this.logger.warn(
        `Could not remove email job id=${jobId}: ${error instanceof Error ? error.name : 'error'}`,
      );
    }
  }
}

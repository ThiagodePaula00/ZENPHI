import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { type Job, UnrecoverableError } from 'bullmq';

import { EMAIL_QUEUE } from './queue.constants.js';

/**
 * Minimal e-mail worker. Phase 2 replaces the handler with the real templates.
 * The worker never logs the job payload.
 */
@Processor(EMAIL_QUEUE, { concurrency: 3 })
export class EmailProcessor extends WorkerHost {
  private readonly logger = new Logger(EmailProcessor.name);

  async process(job: Job): Promise<void> {
    if (job.name !== 'email-test') {
      this.logger.warn(`Unknown email job rejected: ${job.name}`);
      throw new UnrecoverableError('Unknown email job');
    }

    const payload = job.data as unknown;

    if (
      !payload ||
      typeof payload !== 'object' ||
      Object.keys(payload).some((key) => key !== 'requestId')
    ) {
      throw new UnrecoverableError('Invalid email job payload');
    }

    this.logger.log(`Email test job processed (${job.id ?? 'no-id'})`);
  }
}

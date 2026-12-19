import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import { type Job, UnrecoverableError } from 'bullmq';

import { EMAIL_QUEUE } from '../queue/queue.constants.js';
import {
  isEmailJobName,
  validateEmailJobPayload,
} from './email.jobs.js';
import {
  EMAIL_CONFIG,
  EmailPermanentError,
  EmailService,
  type EmailConfigValue,
} from './email.service.js';

/**
 * E-mail worker. The job payload carries internal IDs only: the worker loads
 * the current state, generates tokens when needed and renders the template.
 * Real flows are added in the auth flows phase; this phase handles the test job.
 */
@Processor(EMAIL_QUEUE, { concurrency: 3 })
export class EmailProcessor extends WorkerHost {
  private readonly logger = new Logger(EmailProcessor.name);

  constructor(
    private readonly emailService: EmailService,
    @Inject(EMAIL_CONFIG) private readonly config: EmailConfigValue,
  ) {
    super();
  }

  async process(job: Job): Promise<void> {
    if (!isEmailJobName(job.name)) {
      this.logger.warn('Unknown email job rejected.');
      throw new UnrecoverableError('Unknown email job');
    }

    const payload = validateEmailJobPayload(job.name, job.data);

    if (!payload) {
      this.logger.warn(`Invalid email job payload rejected: ${job.name}`);
      throw new UnrecoverableError('Invalid email job payload');
    }

    if (job.name !== 'email-test') {
      this.logger.warn(`Email job without handler rejected: ${job.name}`);
      throw new UnrecoverableError('Unsupported email job');
    }

    const jobId = String(job.id ?? 'job');

    try {
      await this.emailService.send({
        to: this.config.testRecipient ?? 'test@example.com',
        subject: 'Teste de e-mail ZENφ',
        html: '<p>Este é um e-mail de teste do ZENφ.</p>',
        text: 'Este é um e-mail de teste do ZENφ.',
        idempotencyKey: jobId,
        event: job.name,
      });
    } catch (error) {
      if (error instanceof EmailPermanentError) {
        throw new UnrecoverableError(error.message);
      }

      throw error;
    }
  }
}

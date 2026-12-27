import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import { type Job, UnrecoverableError } from 'bullmq';

import { AccountDeletionService } from '../auth/account-deletion.service.js';
import { EmailJobsService } from '../auth/email-jobs.service.js';
import { isUuid } from './email.jobs.js';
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
import { ACCOUNT_DELETE_JOB, EMAIL_QUEUE } from '../queue/queue.constants.js';
import { EMAIL_WORKER_OPTIONS } from '../queue/worker.options.js';

/**
 * Queue worker. E-mail jobs carry internal IDs only: the worker loads the
 * current state, generates tokens when needed and renders the template.
 * The `account-delete` job runs the scheduled deletion at its due time.
 */
@Processor(EMAIL_QUEUE, EMAIL_WORKER_OPTIONS)
export class EmailProcessor extends WorkerHost {
  private readonly logger = new Logger(EmailProcessor.name);

  constructor(
    private readonly emailService: EmailService,
    @Inject(EMAIL_CONFIG) private readonly config: EmailConfigValue,
    private readonly emailJobs: EmailJobsService,
    private readonly accountDeletion: AccountDeletionService,
  ) {
    super();
  }

  async process(job: Job): Promise<void> {
    if (job.name === ACCOUNT_DELETE_JOB) {
      await this.processAccountDeletion(job);
      return;
    }

    if (!isEmailJobName(job.name)) {
      this.logger.warn('Unknown job rejected.');
      throw new UnrecoverableError('Unknown job');
    }

    const payload = validateEmailJobPayload(job.name, job.data);

    if (!payload) {
      this.logger.warn(`Invalid email job payload rejected: ${job.name}`);
      throw new UnrecoverableError('Invalid email job payload');
    }

    const jobId = String(job.id ?? 'job');

    try {
      if (job.name === 'email-test') {
        await this.emailService.send({
          to: this.config.testRecipient ?? 'test@example.com',
          subject: 'Teste de e-mail ZENφ',
          html: '<p>Este é um e-mail de teste do ZENφ.</p>',
          text: 'Este é um e-mail de teste do ZENφ.',
          idempotencyKey: jobId,
          event: job.name,
        });
        return;
      }

      await this.emailJobs.process(job.name, payload, jobId);
    } catch (error) {
      if (error instanceof EmailPermanentError) {
        throw new UnrecoverableError(error.message);
      }

      throw error;
    }
  }

  private async processAccountDeletion(job: Job): Promise<void> {
    const data = job.data as unknown;

    if (
      !data ||
      typeof data !== 'object' ||
      Array.isArray(data) ||
      Object.keys(data).some(
        (key) => key !== 'userId' && key !== 'deletionId',
      )
    ) {
      throw new UnrecoverableError('Invalid account deletion job payload');
    }

    const payload = data as Record<string, unknown>;

    if (!isUuid(payload.userId) || !isUuid(payload.deletionId)) {
      throw new UnrecoverableError('Invalid account deletion job payload');
    }

    await this.accountDeletion.executeScheduled(
      payload.userId,
      payload.deletionId,
    );
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job | undefined, error: Error): Promise<void> {
    this.logger.error(
      `Email job failed: name=${job?.name ?? 'unknown'} id=${job?.id ?? 'unknown'} attempts=${job?.attemptsMade ?? 0} error=${error.name}`,
    );

    const attempts = job?.opts.attempts ?? 1;
    const isFinalAttempt =
      error instanceof UnrecoverableError ||
      (job !== undefined && job.attemptsMade >= attempts);

    if (job?.name !== 'newsletter-back-in-stock' || !isFinalAttempt) return;

    const data = job.data as unknown;
    const alertId =
      data && typeof data === 'object' && !Array.isArray(data)
        ? (data as Record<string, unknown>).alertId
        : undefined;

    if (typeof alertId === 'string') {
      await this.emailJobs.releaseStockAlert(alertId);
    }
  }
}

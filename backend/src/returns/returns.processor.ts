import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { type Job, UnrecoverableError } from 'bullmq';

import {
  PAYMENT_REFUND_JOB,
  RETURN_EXPIRE_JOB,
  RETURN_REFUND_JOB,
  RETURNS_QUEUE,
} from '../queue/queue.constants.js';
import { RETURN_WORKER_OPTIONS } from '../queue/worker.options.js';
import { isUuid } from '../email/email.jobs.js';
import { PaymentRefundsService } from '../orders/payment-refunds.service.js';
import { ReturnsService } from './returns.service.js';

function parseUuidPayload(data: unknown, field: string): string | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;

  const record = data as Record<string, unknown>;
  const keys = Object.keys(record);

  if (keys.length !== 1 || keys[0] !== field) return null;

  return isUuid(record[field]) ? record[field] : null;
}

/** Consumes return expiry/refund and payment refund jobs in the isolated worker. */
@Processor(RETURNS_QUEUE, RETURN_WORKER_OPTIONS)
export class ReturnsProcessor extends WorkerHost {
  private readonly logger = new Logger(ReturnsProcessor.name);

  constructor(
    private readonly returns: ReturnsService,
    private readonly paymentRefunds: PaymentRefundsService,
  ) {
    super();
  }

  async process(job: Job): Promise<void> {
    if (job.name === PAYMENT_REFUND_JOB) {
      const refundId = parseUuidPayload(job.data, 'refundId');

      if (!refundId) {
        throw new UnrecoverableError('Invalid payment refund job payload');
      }

      await this.paymentRefunds.processRefund(refundId);
      return;
    }

    const returnId = parseUuidPayload(job.data, 'returnId');

    if (!returnId) {
      throw new UnrecoverableError('Invalid return job payload');
    }

    if (job.name === RETURN_EXPIRE_JOB) {
      await this.returns.expire(returnId);
      return;
    }

    if (job.name === RETURN_REFUND_JOB) {
      await this.returns.processRefund(returnId);
      return;
    }

    throw new UnrecoverableError('Unknown job');
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job | undefined, error: Error): void {
    this.logger.error(
      `Return job failed: name=${job?.name ?? 'unknown'} id=${job?.id ?? 'unknown'} attempts=${job?.attemptsMade ?? 0} error=${error.name}`,
    );
  }
}

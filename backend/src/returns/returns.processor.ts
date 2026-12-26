import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { type Job, UnrecoverableError } from 'bullmq';

import {
  RETURN_EXPIRE_JOB,
  RETURN_REFUND_JOB,
  RETURNS_QUEUE,
} from '../queue/queue.constants.js';
import { RETURN_WORKER_OPTIONS } from '../queue/worker.options.js';
import { isUuid } from '../email/email.jobs.js';
import { ReturnsService } from './returns.service.js';

const PAYLOAD_KEYS = ['returnId'];

function parseReturnJob(data: unknown): string | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;

  const record = data as Record<string, unknown>;
  const keys = Object.keys(record);

  if (
    keys.length !== PAYLOAD_KEYS.length ||
    keys.some((key) => !PAYLOAD_KEYS.includes(key))
  ) {
    return null;
  }

  return isUuid(record.returnId) ? record.returnId : null;
}

/** Consumes return expiry and refund jobs in the isolated worker. */
@Processor(RETURNS_QUEUE, RETURN_WORKER_OPTIONS)
export class ReturnsProcessor extends WorkerHost {
  private readonly logger = new Logger(ReturnsProcessor.name);

  constructor(private readonly returns: ReturnsService) {
    super();
  }

  async process(job: Job): Promise<void> {
    const returnId = parseReturnJob(job.data);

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

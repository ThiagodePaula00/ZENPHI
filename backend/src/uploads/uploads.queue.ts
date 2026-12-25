import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  type OnModuleDestroy,
} from '@nestjs/common';
import { type Job, Queue, QueueEvents } from 'bullmq';
import { randomUUID } from 'node:crypto';

import { bullConnection } from '../config/redis.js';
import {
  INVALID_IMAGE_PREFIX,
  QUEUE_PREFIX,
  UPLOAD_JOB,
  UPLOAD_JOB_OPTIONS,
  UPLOADS_QUEUE,
} from '../queue/queue.constants.js';
import type {
  AllowedImageMime,
  StoredUpload,
  UploadMode,
} from './uploads.config.js';

export type UploadJobInput = {
  buffer: Buffer;
  detectedMime: AllowedImageMime;
  mode: UploadMode;
};

const DEFAULT_UPLOAD_JOB_TIMEOUT_MS = 25_000;

function uploadJobTimeoutMs(): number {
  const raw = process.env.UPLOAD_JOB_TIMEOUT_MS;

  if (raw === undefined || raw.trim() === '') {
    return DEFAULT_UPLOAD_JOB_TIMEOUT_MS;
  }

  const value = Number(raw);

  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(
      'Configuração inválida: UPLOAD_JOB_TIMEOUT_MS deve ser um inteiro positivo.',
    );
  }

  return value;
}

/**
 * Enqueues image jobs and waits for the worker result. The HTTP process never
 * runs Sharp; it only waits for the job outcome with a short timeout.
 */
@Injectable()
export class UploadsQueue implements OnModuleDestroy {
  private readonly logger = new Logger(UploadsQueue.name);
  private readonly events: QueueEvents;
  private readonly waitTimeoutMs: number;

  constructor(@InjectQueue(UPLOADS_QUEUE) private readonly queue: Queue) {
    this.events = new QueueEvents(UPLOADS_QUEUE, {
      connection: bullConnection(),
      prefix: QUEUE_PREFIX,
    });
    this.waitTimeoutMs = uploadJobTimeoutMs();
  }

  async processAndStore(input: UploadJobInput): Promise<StoredUpload> {
    let job: Job;

    try {
      job = await this.queue.add(
        UPLOAD_JOB,
        {
          buffer: input.buffer.toString('base64'),
          detectedMime: input.detectedMime,
          mode: input.mode,
        },
        { ...UPLOAD_JOB_OPTIONS, jobId: `upload-${randomUUID()}` },
      );
    } catch {
      throw new ServiceUnavailableException(
        'Serviço de upload indisponível no momento. Tente novamente.',
      );
    }

    try {
      const result = await job.waitUntilFinished(this.events, this.waitTimeoutMs);
      return result as StoredUpload;
    } catch (error) {
      const reason = error instanceof Error ? error.message : '';

      if (reason.startsWith(INVALID_IMAGE_PREFIX)) {
        throw new BadRequestException(reason.slice(INVALID_IMAGE_PREFIX.length));
      }

      const outcome = reason.includes('timed out') ? 'timeout' : 'failed';
      this.logger.warn(
        `Upload job did not finish: id=${job.id ?? 'unknown'} outcome=${outcome}`,
      );
      throw new ServiceUnavailableException(
        'Não foi possível processar a imagem agora. Tente novamente.',
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.events.close();
  }
}

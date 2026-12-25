import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { HttpException, Logger } from '@nestjs/common';
import { type Job, UnrecoverableError } from 'bullmq';

import {
  INVALID_IMAGE_PREFIX,
  UPLOAD_JOB,
  UPLOADS_QUEUE,
} from '../queue/queue.constants.js';
import { UPLOAD_WORKER_OPTIONS } from '../queue/worker.options.js';
import { ImageProcessingService } from './image-processing.service.js';
import {
  ALLOWED_IMAGE_MIMES,
  uploadMaxBytes,
  type AllowedImageMime,
  type StoredUpload,
  type UploadMode,
} from './uploads.config.js';

type UploadJobPayload = {
  buffer: string;
  detectedMime: AllowedImageMime;
  mode: UploadMode;
};

const PAYLOAD_KEYS = ['buffer', 'detectedMime', 'mode'];

function parseUploadJob(data: unknown): UploadJobPayload | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;

  const record = data as Record<string, unknown>;
  const keys = Object.keys(record);

  if (
    keys.length !== PAYLOAD_KEYS.length ||
    keys.some((key) => !PAYLOAD_KEYS.includes(key))
  ) {
    return null;
  }

  if (typeof record.buffer !== 'string' || record.buffer.length === 0) {
    return null;
  }

  if (record.buffer.length > Math.ceil((uploadMaxBytes() * 4) / 3) + 4) {
    return null;
  }

  if (
    typeof record.detectedMime !== 'string' ||
    !ALLOWED_IMAGE_MIMES.has(record.detectedMime)
  ) {
    return null;
  }

  if (record.mode !== 'default' && record.mode !== 'cutout') {
    return null;
  }

  return {
    buffer: record.buffer,
    detectedMime: record.detectedMime as AllowedImageMime,
    mode: record.mode,
  };
}

function errorMessage(error: HttpException): string {
  const response = error.getResponse();

  if (typeof response === 'string') return response;

  const message = (response as { message?: unknown }).message;

  if (typeof message === 'string') return message;

  if (Array.isArray(message) && typeof message[0] === 'string') {
    return message[0];
  }

  return 'Imagem inválida.';
}

/** Consumes image jobs in the isolated worker and runs Sharp there. */
@Processor(UPLOADS_QUEUE, UPLOAD_WORKER_OPTIONS)
export class UploadProcessor extends WorkerHost {
  private readonly logger = new Logger(UploadProcessor.name);

  constructor(private readonly images: ImageProcessingService) {
    super();
  }

  async process(job: Job): Promise<StoredUpload> {
    if (job.name !== UPLOAD_JOB) {
      throw new UnrecoverableError('Unknown job');
    }

    const payload = parseUploadJob(job.data);

    if (!payload) {
      throw new UnrecoverableError('Invalid upload job payload');
    }

    try {
      return await this.images.processAndStore(
        {
          buffer: Buffer.from(payload.buffer, 'base64'),
          detectedMime: payload.detectedMime,
        },
        payload.mode,
      );
    } catch (error) {
      if (error instanceof HttpException) {
        throw new UnrecoverableError(
          `${INVALID_IMAGE_PREFIX}${errorMessage(error)}`,
        );
      }

      throw error;
    }
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job | undefined, error: Error): void {
    this.logger.error(
      `Upload job failed: id=${job?.id ?? 'unknown'} attempts=${job?.attemptsMade ?? 0} error=${error.name}`,
    );
  }
}

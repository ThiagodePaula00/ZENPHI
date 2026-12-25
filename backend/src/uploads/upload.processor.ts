import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { HttpException, Logger } from '@nestjs/common';
import { type Job, UnrecoverableError } from 'bullmq';

import {
  INVALID_IMAGE_PREFIX,
  UPLOAD_JOB,
  UPLOADS_QUEUE,
} from '../queue/queue.constants.js';
import { UPLOAD_WORKER_OPTIONS } from '../queue/worker.options.js';
import {
  ImageProcessingService,
  UploadDiscardedError,
} from './image-processing.service.js';
import {
  ALLOWED_IMAGE_MIMES,
  type AllowedImageMime,
  type StoredUpload,
  type UploadMode,
} from './uploads.config.js';
import {
  isValidTempUploadFile,
  UploadTempService,
} from './upload-temp.service.js';

type UploadJobPayload = {
  file: string;
  detectedMime: AllowedImageMime;
  mode: UploadMode;
  expiresAt: number;
};

const PAYLOAD_KEYS = ['file', 'detectedMime', 'mode', 'expiresAt'];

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

  if (typeof record.file !== 'string' || !isValidTempUploadFile(record.file)) {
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

  if (
    typeof record.expiresAt !== 'number' ||
    !Number.isSafeInteger(record.expiresAt) ||
    record.expiresAt <= 0
  ) {
    return null;
  }

  return {
    file: record.file,
    detectedMime: record.detectedMime as AllowedImageMime,
    mode: record.mode,
    expiresAt: record.expiresAt,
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

  constructor(
    private readonly images: ImageProcessingService,
    private readonly temp: UploadTempService,
  ) {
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

    const tempFile = payload.file;
    const expired = () => Date.now() > payload.expiresAt;
    let keepTempForRetry = false;

    try {
      if (expired()) {
        throw new UnrecoverableError('Upload expired');
      }

      const buffer = await this.temp.read(tempFile);

      if (!buffer) {
        throw new UnrecoverableError('Upload expired or missing');
      }

      if (expired()) {
        throw new UnrecoverableError('Upload expired');
      }

      try {
        return await this.images.processAndStore(
          {
            buffer,
            detectedMime: payload.detectedMime,
          },
          payload.mode,
          { shouldDiscard: expired },
        );
      } catch (error) {
        if (error instanceof UploadDiscardedError) {
          throw new UnrecoverableError('Upload expired');
        }

        if (error instanceof HttpException) {
          throw new UnrecoverableError(
            `${INVALID_IMAGE_PREFIX}${errorMessage(error)}`,
          );
        }

        // Keep the temp file only when BullMQ will retry this job.
        const attempts = job.opts.attempts ?? 1;
        keepTempForRetry =
          !(error instanceof UnrecoverableError) &&
          job.attemptsMade + 1 < attempts;

        throw error;
      }
    } finally {
      if (!keepTempForRetry) {
        await this.temp.remove(tempFile).catch(() => undefined);
      }
    }
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job | undefined, error: Error): void {
    this.logger.error(
      `Upload job failed: id=${job?.id ?? 'unknown'} attempts=${job?.attemptsMade ?? 0} error=${error.name}`,
    );
  }
}

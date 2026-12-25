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
import { StorageService } from './storage.service.js';
import { UploadTempService } from './upload-temp.service.js';

export type UploadJobInput = {
  buffer: Buffer;
  detectedMime: AllowedImageMime;
  mode: UploadMode;
};

const DEFAULT_UPLOAD_JOB_TIMEOUT_MS = 25_000;
const LATE_CLEANUP_DELAY_MS = 3_000;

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
 * Enqueues image jobs and waits for the worker result. The HTTP process writes
 * the image to the shared temp volume and sends only the random filename to
 * Redis; it never runs Sharp.
 */
@Injectable()
export class UploadsQueue implements OnModuleDestroy {
  private readonly logger = new Logger(UploadsQueue.name);
  private readonly events: QueueEvents;
  private readonly waitTimeoutMs: number;
  private readonly cleanupTimers = new Set<NodeJS.Timeout>();

  constructor(
    @InjectQueue(UPLOADS_QUEUE) private readonly queue: Queue,
    private readonly temp: UploadTempService,
    private readonly storage: StorageService,
  ) {
    this.events = new QueueEvents(UPLOADS_QUEUE, {
      connection: bullConnection(),
      prefix: QUEUE_PREFIX,
    });
    this.waitTimeoutMs = uploadJobTimeoutMs();
  }

  async processAndStore(input: UploadJobInput): Promise<StoredUpload> {
    let tempFile: string;

    try {
      tempFile = await this.temp.write(input.buffer);
    } catch (error) {
      this.logger.error(
        `Failed to stage upload: error=${error instanceof Error ? error.name : 'error'}`,
      );
      throw new ServiceUnavailableException(
        'Serviço de upload indisponível no momento. Tente novamente.',
      );
    }

    const jobId = `upload-${randomUUID()}`;
    let job: Job;

    try {
      job = await this.queue.add(
        UPLOAD_JOB,
        {
          file: tempFile,
          detectedMime: input.detectedMime,
          mode: input.mode,
          expiresAt: Date.now() + this.waitTimeoutMs,
        },
        { ...UPLOAD_JOB_OPTIONS, jobId },
      );
    } catch {
      await this.temp.remove(tempFile).catch(() => undefined);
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
        await this.temp.remove(tempFile).catch(() => undefined);
        throw new BadRequestException(reason.slice(INVALID_IMAGE_PREFIX.length));
      }

      const outcome = reason.includes('timed out') ? 'timeout' : 'failed';
      this.logger.warn(
        `Upload job did not finish: id=${job.id ?? 'unknown'} outcome=${outcome}`,
      );
      await this.cleanupFailedJob(jobId, tempFile);
      throw new ServiceUnavailableException(
        'Não foi possível processar a imagem agora. Tente novamente.',
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    for (const timer of this.cleanupTimers) clearTimeout(timer);
    this.cleanupTimers.clear();
    await this.events.close();
  }

  /**
   * Removes the temp file and the unfinished job. If the worker finishes right
   * after the timeout, the expiry check in the worker discards the result; a
   * short delayed check also removes a late completed file as a second guard.
   */
  private async cleanupFailedJob(
    jobId: string,
    tempFile: string,
  ): Promise<void> {
    await this.temp.remove(tempFile).catch(() => undefined);

    try {
      const job = await this.queue.getJob(jobId);

      if (!job) return;

      const state = await job.getState();

      if (state === 'completed') {
        await this.removeCompletedOutput(job);
        return;
      }

      if (state === 'active') {
        this.scheduleLateCleanup(jobId);
        return;
      }

      if (
        state === 'failed' ||
        state === 'waiting' ||
        state === 'delayed' ||
        state === 'prioritized' ||
        state === 'waiting-children'
      ) {
        await job.remove().catch(() => undefined);
      }
    } catch {
      this.scheduleLateCleanup(jobId);
    }
  }

  private scheduleLateCleanup(jobId: string): void {
    const timer = setTimeout(() => {
      this.cleanupTimers.delete(timer);
      void this.cleanupLateJob(jobId);
    }, LATE_CLEANUP_DELAY_MS);

    timer.unref?.();
    this.cleanupTimers.add(timer);
  }

  private async cleanupLateJob(jobId: string): Promise<void> {
    try {
      const job = await this.queue.getJob(jobId);

      if (!job) return;

      const state = await job.getState();

      if (state === 'completed') {
        await this.removeCompletedOutput(job);
        return;
      }

      if (
        state === 'failed' ||
        state === 'waiting' ||
        state === 'delayed' ||
        state === 'prioritized' ||
        state === 'waiting-children'
      ) {
        await job.remove().catch(() => undefined);
      }
    } catch (error) {
      this.logger.warn(
        `Upload cleanup failed: id=${jobId} error=${error instanceof Error ? error.name : 'error'}`,
      );
    }
  }

  private async removeCompletedOutput(job: Job): Promise<void> {
    const result = job.returnvalue as StoredUpload | null;

    if (result && typeof result === 'object' && typeof result.filename === 'string') {
      await this.storage.delete(result.filename).catch(() => undefined);
    }

    await job.remove().catch(() => undefined);
  }
}

import {
  BadRequestException,
  Injectable,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { UploadRateLimiter } from './upload-rate-limiter.service.js';
import { UploadsQueue } from './uploads.queue.js';
import {
  ALLOWED_IMAGE_MIMES,
  configInt,
  DEFAULT_UPLOAD_MAX_BYTES,
  type DetectedImageFile,
  type StoredUpload,
  type UploadMode,
} from './uploads.config.js';

/**
 * API-side upload facade. Validates the basic request limits and delegates the
 * CPU-heavy Sharp work to the uploads queue, consumed by the isolated worker.
 */
@Injectable()
export class UploadsService {
  private readonly maxBytes: number;

  constructor(
    config: ConfigService,
    private readonly queue: UploadsQueue,
    private readonly limiter: UploadRateLimiter,
  ) {
    this.maxBytes = configInt(config, 'UPLOAD_MAX_BYTES', DEFAULT_UPLOAD_MAX_BYTES);
  }

  async processAndStore(
    _userId: string,
    file: DetectedImageFile,
    mode: UploadMode,
  ): Promise<StoredUpload> {
    if (!ALLOWED_IMAGE_MIMES.has(file.detectedMime)) {
      throw new UnsupportedMediaTypeException(
        'Formato inválido. Envie uma imagem JPEG, PNG ou WebP.',
      );
    }

    if (file.buffer.length === 0) {
      throw new BadRequestException('O arquivo está vazio.');
    }

    if (file.buffer.length > this.maxBytes) {
      throw new PayloadTooLargeException('Arquivo muito grande.');
    }

    const release = this.limiter.acquire();

    try {
      return await this.queue.processAndStore({
        buffer: file.buffer,
        detectedMime: file.detectedMime,
        mode,
      });
    } finally {
      release();
    }
  }
}

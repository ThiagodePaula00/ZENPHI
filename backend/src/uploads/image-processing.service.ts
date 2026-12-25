import {
  BadRequestException,
  Injectable,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';

import { StorageService } from './storage.service.js';
import {
  ALLOWED_IMAGE_MIMES,
  configInt,
  DEFAULT_UPLOAD_MAX_BYTES,
  DEFAULT_UPLOAD_MAX_DIMENSION,
  DEFAULT_UPLOAD_MAX_WIDTH,
  DEFAULT_UPLOAD_MIN_DIMENSION,
  DEFAULT_UPLOAD_WEBP_QUALITY,
  type DetectedImageFile,
  type StoredUpload,
  type UploadMode,
} from './uploads.config.js';

const SHARP_FORMAT_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpeg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/** Thrown when the request already timed out and the output must be dropped. */
export class UploadDiscardedError extends Error {
  constructor() {
    super('Upload expired');
    this.name = 'UploadDiscardedError';
  }
}

export type ImageProcessingOptions = {
  /** Checked before and after saving; true means discard the result. */
  shouldDiscard?: () => boolean;
};

/**
 * Sharp processing and storage. Runs inside the worker process, never inside
 * the HTTP request process. The API only validates the upload basics and
 * enqueues the job.
 */
@Injectable()
export class ImageProcessingService {
  private readonly maxBytes: number;
  private readonly maxWidth: number;
  private readonly minDimension: number;
  private readonly maxDimension: number;
  private readonly quality: number;

  constructor(
    config: ConfigService,
    private readonly storage: StorageService,
  ) {
    this.maxBytes = configInt(config, 'UPLOAD_MAX_BYTES', DEFAULT_UPLOAD_MAX_BYTES);
    this.maxWidth = configInt(
      config,
      'UPLOAD_MAX_WIDTH',
      DEFAULT_UPLOAD_MAX_WIDTH,
    );
    this.minDimension = configInt(
      config,
      'UPLOAD_MIN_DIMENSION',
      DEFAULT_UPLOAD_MIN_DIMENSION,
    );
    this.maxDimension = configInt(
      config,
      'UPLOAD_MAX_DIMENSION',
      DEFAULT_UPLOAD_MAX_DIMENSION,
    );
    this.quality = Math.min(
      100,
      configInt(config, 'UPLOAD_WEBP_QUALITY', DEFAULT_UPLOAD_WEBP_QUALITY),
    );
  }

  async processAndStore(
    file: Pick<DetectedImageFile, 'buffer' | 'detectedMime'>,
    mode: UploadMode,
    options: ImageProcessingOptions = {},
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

    const inputOptions = {
      limitInputPixels: this.maxDimension * this.maxDimension,
      failOn: 'error' as const,
    };

    let metadata: Awaited<ReturnType<ReturnType<typeof sharp>['metadata']>>;

    try {
      metadata = await sharp(file.buffer, inputOptions).metadata();
    } catch {
      throw new BadRequestException('Imagem inválida ou corrompida.');
    }

    const expectedFormat = SHARP_FORMAT_BY_MIME[file.detectedMime];

    if (!metadata.format || metadata.format !== expectedFormat) {
      throw new BadRequestException('Imagem inválida ou corrompida.');
    }

    const width = metadata.width ?? 0;
    const height = metadata.height ?? 0;

    if (width < this.minDimension || height < this.minDimension) {
      throw new BadRequestException(
        `A imagem deve ter pelo menos ${this.minDimension}x${this.minDimension} pixels.`,
      );
    }

    if (width > this.maxDimension || height > this.maxDimension) {
      throw new BadRequestException(
        `A imagem deve ter no máximo ${this.maxDimension}x${this.maxDimension} pixels.`,
      );
    }

    if (mode === 'cutout') {
      if (!metadata.hasAlpha) {
        throw new BadRequestException(
          'A imagem precisa ter fundo transparente (PNG com canal alfa).',
        );
      }

      const stats = await sharp(file.buffer, inputOptions).stats();
      const alpha = stats.channels[3];

      if (!alpha || alpha.min === 255) {
        throw new BadRequestException(
          'A imagem precisa ter fundo transparente (canal alfa com transparência).',
        );
      }
    }

    let data: Buffer;
    let info: { width: number; height: number; size: number };

    try {
      // Rename/re-encode to strip EXIF, GPS, XMP and any hidden payloads.
      // No .withMetadata() on purpose: metadata must not survive.
      const output = await sharp(file.buffer, inputOptions)
        .rotate()
        .resize({ width: this.maxWidth, withoutEnlargement: true })
        .webp({ quality: this.quality, alphaQuality: this.quality })
        .toBuffer({ resolveWithObject: true });

      data = output.data;
      info = output.info;
    } catch {
      throw new BadRequestException('Não foi possível processar a imagem.');
    }

    if (options.shouldDiscard?.()) {
      throw new UploadDiscardedError();
    }

    const filename = `${randomUUID()}.webp`;
    const url = await this.storage.save(filename, data);

    if (options.shouldDiscard?.()) {
      await this.storage.delete(filename).catch(() => undefined);
      throw new UploadDiscardedError();
    }

    return {
      filename,
      url,
      width: info.width,
      height: info.height,
      bytes: info.size,
      format: 'webp',
      mode,
    };
  }
}

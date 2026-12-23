import type { ConfigService } from '@nestjs/config';

export const DEFAULT_UPLOAD_MAX_BYTES = 5 * 1024 * 1024;
export const DEFAULT_UPLOAD_MAX_WIDTH = 1920;
export const DEFAULT_UPLOAD_MIN_DIMENSION = 50;
export const DEFAULT_UPLOAD_MAX_DIMENSION = 4096;
export const DEFAULT_UPLOAD_WEBP_QUALITY = 85;
export const DEFAULT_UPLOAD_MAX_CONCURRENT = 4;

export const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export type AllowedImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

export type UploadedFile = {
  buffer: Buffer;
  originalname?: string;
  mimetype?: string;
  size?: number;
};

export type DetectedImageFile = UploadedFile & {
  detectedMime: AllowedImageMime;
};

export type UploadMode = 'default' | 'cutout';

export type StoredUpload = {
  filename: string;
  url: string;
  width: number;
  height: number;
  bytes: number;
  format: 'webp';
  mode: UploadMode;
};

// Parses a positive integer env var and fails closed on invalid values.
export function configInt(
  config: ConfigService,
  key: string,
  fallback: number,
): number {
  const raw = config.get<string | number>(key);

  if (raw === undefined || raw === '') return fallback;

  const value = Number(raw);

  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${key} must be a positive integer.`);
  }

  return value;
}

/**
 * Reads UPLOAD_MAX_BYTES synchronously for FileInterceptor limits.
 * Missing uses the default; an invalid value fails closed at startup.
 */
export function uploadMaxBytes(
  env: NodeJS.ProcessEnv = process.env,
): number {
  const raw = env.UPLOAD_MAX_BYTES;

  if (raw === undefined || raw.trim() === '') {
    return DEFAULT_UPLOAD_MAX_BYTES;
  }

  const value = Number(raw);

  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(
      'Variável de ambiente UPLOAD_MAX_BYTES inválida. Use um inteiro positivo em bytes.',
    );
  }

  return value;
}

const FILENAME_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/;

export function isValidUploadFilename(filename: string): boolean {
  return FILENAME_PATTERN.test(filename);
}

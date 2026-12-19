import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  PayloadTooLargeException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';

import { configInt, DEFAULT_UPLOAD_MAX_BYTES } from './uploads.config.js';

// Maps Multer/Nest file-size failures to a clear Portuguese 413 response.
@Catch(PayloadTooLargeException)
export class UploadExceptionFilter implements ExceptionFilter {
  constructor(private readonly config: ConfigService) {}

  catch(_exception: PayloadTooLargeException, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const maxBytes = configInt(
      this.config,
      'UPLOAD_MAX_BYTES',
      DEFAULT_UPLOAD_MAX_BYTES,
    );
    const maxMb = Math.max(1, Math.round(maxBytes / (1024 * 1024)));

    response.status(413).json({
      statusCode: 413,
      message: `Arquivo muito grande. O limite é ${maxMb} MB.`,
      error: 'Payload Too Large',
    });
  }
}

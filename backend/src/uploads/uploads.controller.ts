import {
  Controller,
  Get,
  NotFoundException,
  Param,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';

import { StorageService } from './storage.service.js';
import { isValidUploadFilename } from './uploads.config.js';

// Public read route for storefront/admin images. Filenames are UUID + .webp only,
// so the regex blocks path traversal and arbitrary file reads.
@Controller('uploads')
export class UploadsController {
  constructor(private readonly storage: StorageService) {}

  @Get(':filename')
  async serve(
    @Param('filename') filename: string,
    @Res() response: Response,
  ): Promise<void> {
    if (!isValidUploadFilename(filename)) {
      throw new NotFoundException('Imagem não encontrada.');
    }

    const data = await this.storage.read(filename);

    if (!data) {
      throw new NotFoundException('Imagem não encontrada.');
    }

    response.setHeader('Content-Type', 'image/webp');
    response.setHeader('Content-Length', String(data.length));
    response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    response.setHeader('Content-Security-Policy', "default-src 'none'");
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.status(200).end(data);
  }
}

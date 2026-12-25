import {
  BadRequestException,
  Injectable,
  PipeTransform,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { fileTypeFromBuffer } from 'file-type';

import {
  ALLOWED_IMAGE_MIMES,
  type AllowedImageMime,
  type DetectedImageFile,
  type UploadedFile,
} from './uploads.config.js';

// First line of defense: checks that the uploaded buffer really is JPEG, PNG or WebP
// by its magic bytes. Dimensions and re-encoding happen in the worker (ImageProcessingService).
@Injectable()
export class ParseImagePipe
  implements PipeTransform<UploadedFile | undefined, Promise<DetectedImageFile>>
{
  async transform(file: UploadedFile | undefined): Promise<DetectedImageFile> {
    if (!file || !Buffer.isBuffer(file.buffer)) {
      throw new BadRequestException('Envie uma imagem no campo "file".');
    }

    if (file.buffer.length === 0) {
      throw new BadRequestException('O arquivo está vazio.');
    }

    let detected: { mime: string } | undefined;

    try {
      detected = await fileTypeFromBuffer(file.buffer);
    } catch {
      throw new BadRequestException('Imagem inválida ou corrompida.');
    }

    // Trust only the detected magic bytes, never the client's mimetype.
    if (!detected || !ALLOWED_IMAGE_MIMES.has(detected.mime)) {
      throw new UnsupportedMediaTypeException(
        'Formato inválido. Envie uma imagem JPEG, PNG ou WebP.',
      );
    }

    return Object.assign(file, {
      detectedMime: detected.mime as AllowedImageMime,
    });
  }
}

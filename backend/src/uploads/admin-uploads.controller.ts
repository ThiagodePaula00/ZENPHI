import {
  Controller,
  Delete,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Query,
  UploadedFile,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';

import { AdminGuard } from '../auth/admin.guard.js';
import {
  CurrentUser,
  JwtAuthGuard,
  OriginGuard,
  type AuthUser,
} from '../auth/guards.js';
import { logEvent } from '../common/logging.js';
import { ParseImagePipe } from './image-validation.pipe.js';
import { StorageService } from './storage.service.js';
import { UploadExceptionFilter } from './upload-exception.filter.js';
import { UploadRateLimitGuard } from './upload-rate-limiter.service.js';
import { UploadImageDto } from './uploads.dto.js';
import { UploadsService } from './uploads.service.js';
import {
  isValidUploadFilename,
  uploadMaxBytes,
  type DetectedImageFile,
  type StoredUpload,
} from './uploads.config.js';

const UPLOAD_LIMITS = { fileSize: uploadMaxBytes(), files: 1 };

@Controller('admin/uploads')
@UseGuards(JwtAuthGuard, AdminGuard, UploadRateLimitGuard, OriginGuard)
export class AdminUploadsController {
  constructor(
    private readonly uploads: UploadsService,
    private readonly storage: StorageService,
  ) {}

  @Post()
  @UseFilters(UploadExceptionFilter)
  @UseInterceptors(FileInterceptor('file', { limits: UPLOAD_LIMITS }))
  upload(
    @CurrentUser() user: AuthUser,
    @Query() query: UploadImageDto,
    @UploadedFile(ParseImagePipe) file: DetectedImageFile,
  ): Promise<StoredUpload> {
    logEvent('info', 'admin_action', {
      action: 'upload.create',
      userId: user.id,
      mode: query.mode ?? 'default',
    });
    return this.uploads.processAndStore(user.id, file, query.mode ?? 'default');
  }

  @Delete(':filename')
  @HttpCode(204)
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('filename') filename: string,
  ): Promise<void> {
    if (!isValidUploadFilename(filename)) {
      throw new NotFoundException('Imagem não encontrada.');
    }

    logEvent('info', 'admin_action', {
      action: 'upload.delete',
      userId: user.id,
    });

    await this.storage.delete(filename);
  }
}

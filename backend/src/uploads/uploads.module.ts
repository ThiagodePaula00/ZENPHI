import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import {
  MulterModule,
  type MulterModuleOptions,
} from '@nestjs/platform-express';
import { memoryStorage } from 'multer';

import { AuthModule } from '../auth/auth.module.js';
import { QueueModule } from '../queue/queue.module.js';
import { AdminUploadsController } from './admin-uploads.controller.js';
import { ParseImagePipe } from './image-validation.pipe.js';
import { ImageProcessingService } from './image-processing.service.js';
import { StorageService } from './storage.service.js';
import {
  UploadRateLimitGuard,
  UploadRateLimiter,
} from './upload-rate-limiter.service.js';
import { UploadTempService } from './upload-temp.service.js';
import { UploadsController } from './uploads.controller.js';
import { UploadsQueue } from './uploads.queue.js';
import { UploadsService } from './uploads.service.js';
import { configInt, DEFAULT_UPLOAD_MAX_BYTES } from './uploads.config.js';

@Module({
  imports: [
    ConfigModule,
    AuthModule,
    QueueModule,
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService): MulterModuleOptions => ({
        // Files stay in memory so nothing is written before validation.
        storage: memoryStorage(),
        limits: {
          fileSize: configInt(config, 'UPLOAD_MAX_BYTES', DEFAULT_UPLOAD_MAX_BYTES),
          files: 1,
          fields: 2,
          fieldSize: 1024,
        },
      }),
    }),
  ],
  controllers: [UploadsController, AdminUploadsController],
  providers: [
    UploadsService,
    UploadsQueue,
    UploadTempService,
    ImageProcessingService,
    StorageService,
    ParseImagePipe,
    UploadRateLimiter,
    UploadRateLimitGuard,
  ],
  exports: [
    UploadsService,
    UploadTempService,
    ImageProcessingService,
    StorageService,
    ParseImagePipe,
    UploadRateLimitGuard,
  ],
})
export class UploadsModule {}

import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module.js';
import { EmailModule } from '../email/email.module.js';
import { EmailProcessor } from '../email/email.processor.js';
import { ReturnsModule } from '../returns/returns.module.js';
import { ReturnsProcessor } from '../returns/returns.processor.js';
import { UploadProcessor } from '../uploads/upload.processor.js';
import { UploadsModule } from '../uploads/uploads.module.js';

/** BullMQ consumers loaded only by the worker entrypoint. */
@Module({
  imports: [EmailModule, AuthModule, UploadsModule, ReturnsModule],
  providers: [EmailProcessor, UploadProcessor, ReturnsProcessor],
})
export class JobsModule {}

import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module.js';
import { EmailModule } from '../email/email.module.js';
import { EmailProcessor } from '../email/email.processor.js';

/** Registers the BullMQ worker after both e-mail and auth providers exist. */
@Module({
  imports: [EmailModule, AuthModule],
  providers: [EmailProcessor],
})
export class JobsModule {}

import { Module } from '@nestjs/common';
import { Resend } from 'resend';

import { emailConfig } from '../config/email.js';
import { EmailProcessor } from './email.processor.js';
import { QueueModule } from '../queue/queue.module.js';
import { EMAIL_CONFIG, EmailService, RESEND_CLIENT } from './email.service.js';
import { EmailQueue } from './email.queue.js';

@Module({
  imports: [QueueModule],
  providers: [
    {
      provide: EMAIL_CONFIG,
      useFactory: () => emailConfig(),
    },
    {
      provide: RESEND_CLIENT,
      inject: [EMAIL_CONFIG],
      useFactory: (config: ReturnType<typeof emailConfig>) =>
        config.apiKey ? new Resend(config.apiKey) : null,
    },
    EmailService,
    EmailQueue,
    EmailProcessor,
  ],
  exports: [EmailService, EmailQueue],
})
export class EmailModule {}

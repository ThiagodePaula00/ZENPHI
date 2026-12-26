import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module.js';
import { EmailModule } from '../email/email.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { QueueModule } from '../queue/queue.module.js';
import { UploadsModule } from '../uploads/uploads.module.js';
import {
  AdminReturnsController,
  AdminSettingsController,
  ReturnsController,
} from './returns.controller.js';
import { ReturnsQueue } from './returns.queue.js';
import { ReturnsService } from './returns.service.js';

@Module({
  imports: [AuthModule, EmailModule, OrdersModule, QueueModule, UploadsModule],
  controllers: [
    ReturnsController,
    AdminReturnsController,
    AdminSettingsController,
  ],
  providers: [ReturnsService, ReturnsQueue],
  exports: [ReturnsService, ReturnsQueue],
})
export class ReturnsModule {}

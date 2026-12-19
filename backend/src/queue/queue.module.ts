import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';

import { bullConnection } from '../config/redis.js';
import { EMAIL_QUEUE, QUEUE_PREFIX } from './queue.constants.js';

@Module({
  imports: [
    BullModule.forRootAsync({
      useFactory: () => ({
        connection: bullConnection(),
        prefix: QUEUE_PREFIX,
      }),
    }),
    BullModule.registerQueue({ name: EMAIL_QUEUE }),
  ],
  exports: [BullModule],
})
export class QueueModule {}

import { Global, Injectable, Module, type OnApplicationShutdown } from '@nestjs/common';
import { Redis } from 'ioredis';

import { redisUrl } from '../config/redis.js';

/**
 * Shared Redis client for app data (rate limits, recently viewed).
 * BullMQ keeps its own connections with maxRetriesPerRequest: null.
 */
@Injectable()
export class RedisService implements OnApplicationShutdown {
  readonly client: Redis;

  constructor() {
    this.client = new Redis(redisUrl(), {
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    });
  }

  async onApplicationShutdown(): Promise<void> {
    try {
      await this.client.quit();
    } catch {
      this.client.disconnect();
    }
  }
}

@Global()
@Module({
  providers: [RedisService],
  exports: [RedisService],
})
export class RedisModule {}

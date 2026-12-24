import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';

import { logEvent } from '../common/logging.js';
import { RateLimitService, serviceUnavailable } from '../common/rate-limit.service.js';
import { RedisService } from '../redis/redis.module.js';

const DEFAULT_TTL_MS = 20_000;

const RELEASE_SCRIPT = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0
`;

/**
 * Short-lived Redis lock for money operations (checkout, payment retry,
 * cancel). The identifier is HMAC-hashed so user ids never appear in Redis.
 * Fails closed when the store is unavailable: a payment must not run twice
 * just because the lock cannot be acquired.
 */
@Injectable()
export class OrderLockService {
  constructor(
    private readonly redis: RedisService,
    private readonly rateLimit: RateLimitService,
  ) {}

  async acquire(
    scope: string,
    identifier: string,
    ttlMs = DEFAULT_TTL_MS,
  ): Promise<(() => Promise<void>) | null> {
    const key = `zenphi:v1:lock:${scope}:${this.rateLimit.hash(identifier)}`;
    const token = randomUUID();
    let result: string | null;

    try {
      result = await this.redis.client.set(key, token, 'PX', ttlMs, 'NX');
    } catch (error) {
      logEvent('error', 'lock_store_unavailable', {
        scope,
        error: error instanceof Error ? error.name : 'error',
      });
      throw serviceUnavailable();
    }

    if (result !== 'OK') return null;

    return async () => {
      try {
        await this.redis.client.eval(RELEASE_SCRIPT, 1, key, token);
      } catch {
        // The lock expires by TTL; nothing else to do here.
      }
    };
  }
}

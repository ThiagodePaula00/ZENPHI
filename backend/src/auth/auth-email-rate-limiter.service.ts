import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';

import {
  RateLimitService,
  type RateLimitRule,
} from '../common/rate-limit.service.js';

export type { RateLimitRule };

/**
 * Redis counter for e-mail and account actions. Delegates to the shared
 * RateLimitService: keys never contain plain e-mail, IP or user id and
 * sensitive actions fail closed with 503 when Redis is unavailable.
 */
@Injectable()
export class AuthEmailRateLimiter {
  constructor(private readonly rateLimit: RateLimitService) {}

  key(scope: string, identifier: string): string {
    return this.rateLimit.key(scope, identifier);
  }

  async enforce(rules: RateLimitRule[]): Promise<void> {
    await this.rateLimit.enforce(rules);
  }

  /** Shared limit for confirmation/reset attempts: per IP and per token hash. */
  async enforceTokenAttempts(ip: string, token: string): Promise<void> {
    const tokenHash = createHash('sha256').update(token).digest('hex');

    await this.enforce([
      { scope: 'token-ip-15m', identifier: ip, limit: 20, windowSeconds: 900 },
      {
        scope: 'token-hash-15m',
        identifier: tokenHash,
        limit: 10,
        windowSeconds: 900,
      },
    ]);
  }
}

import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { createHash, createHmac } from 'node:crypto';

import { RedisService } from '../redis/redis.module.js';

export type RateLimitRule = {
  scope: string;
  /** IP, e-mail, user id or token hash. Hashed again with HMAC before use. */
  identifier: string;
  limit: number;
  windowSeconds: number;
};

const LUA_SCRIPT = `
local blocked = 0
local retry = 0
local count = #KEYS
for i = 1, count do
  local key = KEYS[i]
  local limit = tonumber(ARGV[i])
  local windowMs = tonumber(ARGV[count + i])
  local current = redis.call('INCR', key)
  if current == 1 then
    redis.call('PEXPIRE', key, windowMs)
  end
  if current > limit then
    blocked = 1
    local ttl = redis.call('PTTL', key)
    if ttl > retry then
      retry = ttl
    end
  end
end
return {blocked, retry}
`;

function hmacSecret(): string {
  const secret = process.env.JWT_ACCESS_SECRET;

  if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
    throw new Error('JWT_ACCESS_SECRET ausente ou fraca.');
  }

  return secret;
}

/**
 * Shared counter in Redis for e-mail actions. Keys never contain plain e-mail,
 * IP or user id: every identifier is hashed with HMAC-SHA256.
 */
@Injectable()
export class AuthEmailRateLimiter {
  private readonly logger = new Logger(AuthEmailRateLimiter.name);

  constructor(private readonly redis: RedisService) {}

  key(scope: string, identifier: string): string {
    const hash = createHmac('sha256', hmacSecret())
      .update(identifier)
      .digest('hex');

    return `zenphi:v1:rl:${scope}:${hash}`;
  }

  async enforce(rules: RateLimitRule[]): Promise<void> {
    if (rules.length === 0) return;

    const keys = rules.map((rule) => this.key(rule.scope, rule.identifier));
    const limits = rules.map((rule) => String(rule.limit));
    const windows = rules.map((rule) => String(rule.windowSeconds * 1000));

    let result: [number, number];

    try {
      result = (await this.redis.client.eval(
        LUA_SCRIPT,
        keys.length,
        ...keys,
        ...limits,
        ...windows,
      )) as [number, number];
    } catch (error) {
      // Sensitive e-mail actions fail closed when the counter is unavailable.
      this.logger.error(
        `Rate limit store unavailable: ${error instanceof Error ? error.name : 'error'}`,
      );
      throw new HttpException(
        'Serviço temporariamente indisponível. Tente novamente.',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    const blocked = Number(result?.[0] ?? 0);
    const ttlMs = Number(result?.[1] ?? 0);

    if (blocked === 1) {
      const retryAfter = Math.max(1, Math.ceil(ttlMs / 1000));

      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: 'Muitas tentativas. Tente novamente mais tarde.',
          error: 'Too Many Requests',
          retryAfter,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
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

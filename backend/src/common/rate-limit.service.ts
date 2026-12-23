import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';

import { RedisService } from '../redis/redis.module.js';
import { logEvent } from './logging.js';

export type RateLimitRule = {
  scope: string;
  /** IP, e-mail, user id or token hash. Hashed with HMAC before use. */
  identifier: string;
  limit: number;
  windowSeconds: number;
  /** Ceiling used by the in-memory fallback for public routes. */
  localLimit?: number;
};

export type UnavailablePolicy = 'closed' | 'local';

export type EnforceOptions = {
  /** `closed` = 503 when Redis is down. `local` = public emergency limiter. */
  unavailable?: UnavailablePolicy;
  message?: string;
};

export const FAILURE_WINDOW_SECONDS = 15 * 60;
export const DELAY_THRESHOLD = 3;
export const CHALLENGE_THRESHOLD = 5;
export const DEFAULT_RATE_LIMIT_MESSAGE =
  'Muitas tentativas. Tente novamente mais tarde.';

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

const INCR_WINDOW_SCRIPT = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
return current
`;

export function envInt(
  env: NodeJS.ProcessEnv,
  name: string,
  fallback: number,
): number {
  const raw = env[name];

  if (raw === undefined || raw.trim() === '') return fallback;

  const value = Number(raw);

  if (!Number.isInteger(value) || value <= 0 || value > 1_000_000_000) {
    throw new Error(
      `Variável de ambiente ${name} inválida. Use um inteiro positivo.`,
    );
  }

  return value;
}

/**
 * Progressive delay after repeated failures: 1s, 2s, 4s, 8s, capped at 15s.
 * The account is never locked forever; the delay only slows brute force.
 */
export function progressiveDelaySeconds(failures: number): number {
  if (!Number.isFinite(failures) || failures < DELAY_THRESHOLD) return 0;

  return Math.min(15, 2 ** (failures - DELAY_THRESHOLD));
}

export function expandIpv6(address: string): string[] | null {
  const clean = address.toLowerCase().split('%')[0];

  if (isIP(clean) !== 6) return null;

  const parts = clean.split('::');

  if (parts.length > 2) return null;

  const head = parts[0] ? parts[0].split(':') : [];
  const tail = parts.length === 2 && parts[1] ? parts[1].split(':') : [];

  let groups: string[];

  if (parts.length === 2) {
    const missing = 8 - (head.length + tail.length);

    if (missing < 0) return null;

    groups = [
      ...head,
      ...Array.from({ length: missing }, () => '0'),
      ...tail,
    ];
  } else {
    groups = head;
  }

  // Embedded IPv4 tail (for example 64:ff9b::192.0.2.1) becomes two groups.
  const last = groups[groups.length - 1];

  if (last?.includes('.')) {
    const octets = last.split('.').map(Number);

    if (octets.length !== 4 || octets.some((octet) => !Number.isInteger(octet))) {
      return null;
    }

    groups.splice(
      groups.length - 1,
      1,
      ((octets[0] << 8) | octets[1]).toString(16),
      ((octets[2] << 8) | octets[3]).toString(16),
    );
  }

  if (groups.length !== 8) return null;

  return groups.map((group) => group.padStart(4, '0'));
}

/**
 * Trusted client IP. Express resolves `request.ip` using the configured
 * `trust proxy` hops, so forged X-Forwarded-For headers are ignored when there
 * is no trusted proxy. IPv6 is bucketed by /64; invalid values become `unknown`.
 */
export function clientIp(
  request: Pick<Request, 'ip' | 'socket'>,
): string {
  const raw = request.ip ?? request.socket?.remoteAddress ?? '';
  const first = raw.split(',')[0]?.trim() ?? '';
  const normalized = first.startsWith('::ffff:') ? first.slice(7) : first;
  const version = isIP(normalized);

  if (version === 4) return normalized;

  if (version === 6) {
    const groups = expandIpv6(normalized);

    if (!groups) return 'unknown';

    return `${groups.slice(0, 4).join(':')}::/64`;
  }

  return 'unknown';
}

export function tooManyRequests(
  message = DEFAULT_RATE_LIMIT_MESSAGE,
  retryAfter = 1,
): HttpException {
  return new HttpException(
    {
      statusCode: HttpStatus.TOO_MANY_REQUESTS,
      message,
      error: 'Too Many Requests',
      retryAfter: Math.max(1, Math.ceil(retryAfter)),
    },
    HttpStatus.TOO_MANY_REQUESTS,
  );
}

export function serviceUnavailable(
  message = 'Serviço temporariamente indisponível. Tente novamente.',
): HttpException {
  return new HttpException(
    {
      statusCode: HttpStatus.SERVICE_UNAVAILABLE,
      message,
      error: 'Service Unavailable',
    },
    HttpStatus.SERVICE_UNAVAILABLE,
  );
}

function hmacSecret(): string {
  const secret = process.env.JWT_ACCESS_SECRET;

  if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
    throw new Error('JWT_ACCESS_SECRET ausente ou fraca.');
  }

  return secret;
}

type LocalEntry = { count: number; resetAt: number };

/**
 * Shared Redis rate limiter. Every key is `zenphi:v1:rl:<scope>:<hmac>` so
 * no e-mail, IP or user id is stored in plain text. Rules are checked
 * atomically with Lua and are enforced before expensive work.
 */
@Injectable()
export class RateLimitService {
  private readonly localEntries = new Map<string, LocalEntry>();
  private lastFallbackLogAt = 0;

  constructor(private readonly redis: RedisService) {}

  hash(identifier: string): string {
    return createHmac('sha256', hmacSecret()).update(identifier).digest('hex');
  }

  key(scope: string, identifier: string): string {
    return `zenphi:v1:rl:${scope}:${this.hash(identifier)}`;
  }

  async enforce(
    rules: RateLimitRule[],
    options: EnforceOptions = {},
  ): Promise<void> {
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
      if (options.unavailable === 'local') {
        this.logFallback(ruleScopes(rules));
        this.enforceLocal(rules, options.message);
        return;
      }

      logEvent('error', 'rate_limit_store_unavailable', {
        scopes: ruleScopes(rules),
        error: error instanceof Error ? error.name : 'error',
      });

      throw serviceUnavailable();
    }

    const blocked = Number(result?.[0] ?? 0);
    const ttlMs = Number(result?.[1] ?? 0);

    if (blocked === 1) {
      const retryAfter = Math.max(1, Math.ceil(ttlMs / 1000));

      logEvent('warn', 'rate_limit_blocked', {
        scopes: ruleScopes(rules),
        retry_after: retryAfter,
      });

      throw tooManyRequests(options.message, retryAfter);
    }
  }

  /** Increments a failure/attempt counter and starts its TTL on first hit. */
  async recordFailure(
    scope: string,
    identifier: string,
    windowSeconds = FAILURE_WINDOW_SECONDS,
  ): Promise<number> {
    try {
      const count = (await this.redis.client.eval(
        INCR_WINDOW_SCRIPT,
        1,
        this.key(scope, identifier),
        String(windowSeconds * 1000),
      )) as number;

      return Number(count ?? 0);
    } catch (error) {
      logEvent('error', 'rate_limit_store_unavailable', {
        scopes: [scope],
        error: error instanceof Error ? error.name : 'error',
      });
      throw serviceUnavailable();
    }
  }

  async failureCount(scope: string, identifier: string): Promise<number> {
    try {
      const raw = await this.redis.client.get(this.key(scope, identifier));
      const value = Number(raw ?? 0);

      return Number.isFinite(value) && value > 0 ? value : 0;
    } catch (error) {
      logEvent('error', 'rate_limit_store_unavailable', {
        scopes: [scope],
        error: error instanceof Error ? error.name : 'error',
      });
      throw serviceUnavailable();
    }
  }

  async clearFailures(scope: string, identifier: string): Promise<void> {
    try {
      await this.redis.client.del(this.key(scope, identifier));
    } catch (error) {
      logEvent('error', 'rate_limit_store_unavailable', {
        scopes: [scope],
        error: error instanceof Error ? error.name : 'error',
      });
      throw serviceUnavailable();
    }
  }

  /**
   * Emergency limiter for public GET routes when Redis is unavailable.
   * Sensitive routes never reach here: they fail closed with 503.
   */
  private enforceLocal(rules: RateLimitRule[], message?: string): void {
    const now = Date.now();

    for (const rule of rules) {
      const key = this.key(rule.scope, rule.identifier);
      const limit = rule.localLimit ?? Math.min(rule.limit, 60);
      const entry = this.localEntries.get(key);

      if (!entry || entry.resetAt <= now) {
        this.localEntries.set(key, {
          count: 1,
          resetAt: now + rule.windowSeconds * 1000,
        });
        continue;
      }

      if (entry.count >= limit) {
        const retryAfter = Math.max(
          1,
          Math.ceil((entry.resetAt - now) / 1000),
        );

        logEvent('warn', 'rate_limit_blocked', {
          scopes: [rule.scope],
          source: 'local',
          retry_after: retryAfter,
        });

        throw tooManyRequests(message, retryAfter);
      }

      entry.count += 1;
    }

    if (this.localEntries.size > 10_000) {
      for (const [key, entry] of this.localEntries) {
        if (entry.resetAt <= now) this.localEntries.delete(key);
      }

      // Still over the cap (all entries active): drop the oldest keys so a
      // burst of distinct IPs cannot grow memory without bound.
      while (this.localEntries.size > 10_000) {
        const oldest = this.localEntries.keys().next().value;

        if (oldest === undefined) break;
        this.localEntries.delete(oldest);
      }
    }
  }

  private logFallback(scopes: string[]): void {
    const now = Date.now();

    if (now - this.lastFallbackLogAt < 60_000) return;

    this.lastFallbackLogAt = now;
    logEvent('warn', 'rate_limit_local_fallback', { scopes });
  }
}

function ruleScopes(rules: RateLimitRule[]): string[] {
  return Array.from(new Set(rules.map((rule) => rule.scope)));
}

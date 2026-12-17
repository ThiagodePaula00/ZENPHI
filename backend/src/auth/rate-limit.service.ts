import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import type { Request } from 'express';

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;

type Entry = {
  count: number;
  resetAt: number;
};

export function clientIp(request: Request): string {
  const raw = request.ip ?? request.socket?.remoteAddress ?? 'unknown';
  const ip = raw.startsWith('::ffff:') ? raw.slice(7) : raw;

  if (!ip.includes(':')) return ip;

  const hextets = ip.split(':');

  // Groups IPv6 by /64 so a new address cannot be used on every attempt.
  return `${hextets.slice(0, 4).join(':')}::/64`;
}

export function authRateLimitKey(
  kind: 'ip' | 'email' | 'account',
  value: string,
): string {
  return `${kind}:${value}`;
}

@Injectable()
export class AuthRateLimiter {
  private readonly entries = new Map<string, Entry>();

  check(keys: string[]): void {
    const now = Date.now();

    for (const key of keys) {
      const entry = this.entries.get(key);

      if (!entry) continue;

      if (entry.resetAt <= now) {
        this.entries.delete(key);
        continue;
      }

      if (entry.count >= MAX_FAILURES) {
        const retryAfter = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));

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
  }

  fail(keys: string[]): void {
    const now = Date.now();

    for (const key of keys) {
      const entry = this.entries.get(key);

      if (!entry || entry.resetAt <= now) {
        this.entries.set(key, { count: 1, resetAt: now + WINDOW_MS });
      } else {
        entry.count += 1;
      }
    }

    this.prune(now);
  }

  reset(keys: string[]): void {
    for (const key of keys) this.entries.delete(key);
  }

  private prune(now: number): void {
    if (this.entries.size < 1000) return;

    for (const [key, entry] of this.entries) {
      if (entry.resetAt <= now) this.entries.delete(key);
    }
  }
}

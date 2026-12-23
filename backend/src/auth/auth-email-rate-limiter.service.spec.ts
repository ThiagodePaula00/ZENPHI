import { HttpException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RateLimitService } from '../common/rate-limit.service.js';
import { AuthEmailRateLimiter } from './auth-email-rate-limiter.service.js';

const previousSecret = process.env.JWT_ACCESS_SECRET;

beforeEach(() => {
  process.env.JWT_ACCESS_SECRET = 'x'.repeat(48);
});

afterEach(() => {
  if (previousSecret === undefined) delete process.env.JWT_ACCESS_SECRET;
  else process.env.JWT_ACCESS_SECRET = previousSecret;
});

function makeLimiter(evalResult: [number, number] | Error) {
  const evalMock = vi.fn(async () => {
    if (evalResult instanceof Error) throw evalResult;

    return evalResult;
  });
  const rateLimit = new RateLimitService({
    client: { eval: evalMock },
  } as never);
  const limiter = new AuthEmailRateLimiter(rateLimit);

  return { limiter, evalMock };
}

describe('AuthEmailRateLimiter', () => {
  it('gera chave com prefixo e hash HMAC, sem e-mail/IP/usuário em texto puro', () => {
    const { limiter } = makeLimiter([0, 0]);
    const key = limiter.key('forgot-email-15m', 'user@example.com');

    expect(key).toMatch(/^zenphi:v1:rl:forgot-email-15m:[a-f0-9]{64}$/);
    expect(key).not.toContain('user@example.com');
    expect(key).not.toContain('example');
    expect(limiter.key('forgot-email-15m', 'user@example.com')).toBe(key);
    expect(limiter.key('forgot-email-15m', 'other@example.com')).not.toBe(key);
  });

  it('lança 429 com Retry-After em segundos quando excede o limite', async () => {
    const { limiter, evalMock } = makeLimiter([1, 125_000]);

    await expect(
      limiter.enforce([
        {
          scope: 'resend-user-60s',
          identifier: 'user-id',
          limit: 1,
          windowSeconds: 60,
        },
      ]),
    ).rejects.toSatisfy((error: unknown) => {
      if (!(error instanceof HttpException)) return false;

      const response = error.getResponse() as { retryAfter?: number };

      return error.getStatus() === 429 && response.retryAfter === 125;
    });

    const args = evalMock.mock.calls[0] as unknown[] | undefined;
    const keys = args?.slice(2, 3) ?? [];

    expect(keys[0]).toMatch(/^zenphi:v1:rl:resend-user-60s:[a-f0-9]{64}$/);
    expect(String(keys[0])).not.toContain('user-id');
  });

  it('falha fechado com 503 quando o Redis está indisponível', async () => {
    const { limiter } = makeLimiter(new Error('ECONNREFUSED'));

    await expect(
      limiter.enforce([
        {
          scope: 'forgot-ip-hour',
          identifier: '127.0.0.1',
          limit: 10,
          windowSeconds: 3600,
        },
      ]),
    ).rejects.toSatisfy(
      (error: unknown) =>
        error instanceof HttpException && error.getStatus() === 503,
    );
  });

  it('aplica limite de tentativas por IP e por hash de token', async () => {
    const { limiter, evalMock } = makeLimiter([0, 0]);

    await limiter.enforceTokenAttempts('10.0.0.1', 'raw-token-value');

    const args = evalMock.mock.calls[0] as unknown[] | undefined;
    const numKeys = Number(args?.[1] ?? 0);
    const keys = (args?.slice(2, 2 + numKeys) ?? []) as string[];

    expect(numKeys).toBe(2);
    expect(keys[0]).toMatch(/^zenphi:v1:rl:token-ip-15m:/);
    expect(keys[1]).toMatch(/^zenphi:v1:rl:token-hash-15m:/);
    expect(keys.join(' ')).not.toContain('raw-token-value');
    expect(keys.join(' ')).not.toContain('10.0.0.1');
  });
});

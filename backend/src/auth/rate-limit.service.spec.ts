import { HttpException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  clientIp,
  expandIpv6,
  progressiveDelaySeconds,
  RateLimitService,
} from '../common/rate-limit.service.js';

const previousSecret = process.env.JWT_ACCESS_SECRET;

beforeEach(() => {
  process.env.JWT_ACCESS_SECRET = 'x'.repeat(48);
});

afterEach(() => {
  if (previousSecret === undefined) delete process.env.JWT_ACCESS_SECRET;
  else process.env.JWT_ACCESS_SECRET = previousSecret;
});

/** Minimal fixed-window Redis double shared between instances. */
function makeSharedRedis() {
  const counters = new Map<string, { count: number; resetAt: number }>();
  const evalMock = vi.fn(
    async (
      _script: string,
      numKeys: number,
      ...args: string[]
    ): Promise<[number, number]> => {
      const keys = args.slice(0, numKeys);
      const limits = args.slice(numKeys, numKeys * 2).map(Number);
      const windows = args.slice(numKeys * 2, numKeys * 3).map(Number);
      const now = Date.now();
      let blocked = 0;
      let retry = 0;

      keys.forEach((key, index) => {
        let entry = counters.get(key);

        if (!entry || entry.resetAt <= now) {
          entry = { count: 0, resetAt: now + windows[index] };
          counters.set(key, entry);
        }

        entry.count += 1;

        if (entry.count > limits[index]) {
          blocked = 1;
          retry = Math.max(retry, entry.resetAt - now);
        }
      });

      return [blocked, retry];
    },
  );

  return {
    redis: { client: { eval: evalMock } } as never,
    evalMock,
    counters,
  };
}

describe('clientIp', () => {
  it('normaliza IPv4 e remove prefixo IPv4 mapeado em IPv6', () => {
    expect(clientIp({ ip: '203.0.113.9' } as never)).toBe('203.0.113.9');
    expect(clientIp({ ip: '::ffff:203.0.113.9' } as never)).toBe('203.0.113.9');
  });

  it('agrupa IPv6 pelo /64 mesmo sem zeros expandidos', () => {
    const a = clientIp({ ip: '2001:db8::1' } as never);
    const b = clientIp({ ip: '2001:db8:0:0:abcd::2' } as never);
    const c = clientIp({ ip: '2001:db8:0:1::1' } as never);

    expect(a).toBe('2001:0db8:0000:0000::/64');
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(expandIpv6('2001:db8::1')).toHaveLength(8);
  });

  it('valor inválido vira bucket unknown', () => {
    expect(clientIp({ ip: 'not-an-ip' } as never)).toBe('unknown');
    expect(clientIp({ socket: { remoteAddress: '' } } as never)).toBe('unknown');
  });
});

describe('progressiveDelaySeconds', () => {
  it('não atrasa antes de 3 falhas e cresce até o teto de 15 s', () => {
    expect(progressiveDelaySeconds(0)).toBe(0);
    expect(progressiveDelaySeconds(2)).toBe(0);
    expect(progressiveDelaySeconds(3)).toBe(1);
    expect(progressiveDelaySeconds(4)).toBe(2);
    expect(progressiveDelaySeconds(5)).toBe(4);
    expect(progressiveDelaySeconds(6)).toBe(8);
    expect(progressiveDelaySeconds(7)).toBe(15);
    expect(progressiveDelaySeconds(20)).toBe(15);
  });
});

describe('RateLimitService', () => {
  it('gera chave com prefixo e hash HMAC, sem IP em texto puro', () => {
    const { redis } = makeSharedRedis();
    const service = new RateLimitService(redis);
    const key = service.key('ip-min', '203.0.113.9');

    expect(key).toMatch(/^zenphi:v1:rl:ip-min:[a-f0-9]{64}$/);
    expect(key).not.toContain('203.0.113.9');
  });

  it('lança 429 com Retry-After em segundos quando excede o limite', async () => {
    const { redis } = makeSharedRedis();
    const service = new RateLimitService(redis);
    const rule = {
      scope: 'ip-min',
      identifier: '203.0.113.9',
      limit: 1,
      windowSeconds: 60,
    };

    await service.enforce([rule]);

    await expect(service.enforce([rule])).rejects.toSatisfy(
      (error: unknown) =>
        error instanceof HttpException &&
        error.getStatus() === 429 &&
        (error.getResponse() as { retryAfter?: number }).retryAfter === 60,
    );
  });

  it('duas instâncias e um processo reiniciado compartilham o contador no Redis', async () => {
    const { redis } = makeSharedRedis();
    const first = new RateLimitService(redis);
    const second = new RateLimitService(redis);
    const rule = {
      scope: 'login-ip',
      identifier: '198.51.100.4',
      limit: 1,
      windowSeconds: 900,
    };

    await first.enforce([rule]);

    // Second instance and a cold instance both see the existing counter.
    await expect(second.enforce([rule])).rejects.toMatchObject({
      status: 429,
    });
    await expect(new RateLimitService(redis).enforce([rule])).rejects.toMatchObject({
      status: 429,
    });
  });

  it('falha fechado com 503 em rotas sensíveis quando o Redis cai', async () => {
    const service = new RateLimitService({
      client: {
        eval: vi.fn(async () => {
          throw new Error('ECONNREFUSED');
        }),
      },
    } as never);

    await expect(
      service.enforce([
        {
          scope: 'login-ip',
          identifier: '203.0.113.9',
          limit: 30,
          windowSeconds: 900,
        },
      ]),
    ).rejects.toSatisfy(
      (error: unknown) =>
        error instanceof HttpException && error.getStatus() === 503,
    );
  });

  it('rotas públicas usam limitador local conservador quando o Redis cai', async () => {
    const service = new RateLimitService({
      client: {
        eval: vi.fn(async () => {
          throw new Error('ECONNREFUSED');
        }),
      },
    } as never);
    const rule = {
      scope: 'public-read-min',
      identifier: '203.0.113.9',
      limit: 300,
      windowSeconds: 60,
    };

    await expect(
      service.enforce([rule], { unavailable: 'local' }),
    ).resolves.toBeUndefined();

    // Public fallback is conservative: capped at 60 per window.
    for (let attempt = 0; attempt < 59; attempt += 1) {
      await expect(
        service.enforce([rule], { unavailable: 'local' }),
      ).resolves.toBeUndefined();
    }

    await expect(
      service.enforce([rule], { unavailable: 'local' }),
    ).rejects.toSatisfy(
      (error: unknown) =>
        error instanceof HttpException && error.getStatus() === 429,
    );
  });

  it('conta falhas por conta no Redis e limpa no sucesso', async () => {
    const store = new Map<string, string>();
    const redis = {
      client: {
        eval: vi.fn(async (_script: string, _keys: number, key: string) => {
          const next = Number(store.get(key) ?? 0) + 1;
          store.set(key, String(next));
          return next;
        }),
        get: vi.fn(async (key: string) => store.get(key) ?? null),
        del: vi.fn(async (key: string) => {
          store.delete(key);
          return 1;
        }),
      },
    } as never;
    const service = new RateLimitService(redis);

    expect(await service.recordFailure('login-fail-account', 'a@b.com')).toBe(1);
    expect(await service.recordFailure('login-fail-account', 'a@b.com')).toBe(2);
    expect(await service.failureCount('login-fail-account', 'a@b.com')).toBe(2);

    await service.clearFailures('login-fail-account', 'a@b.com');
    expect(await service.failureCount('login-fail-account', 'a@b.com')).toBe(0);
  });
});

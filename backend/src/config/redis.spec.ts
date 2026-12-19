import { describe, expect, it } from 'vitest';

import { bullConnection, redisUrl } from './redis.js';

describe('redis config', () => {
  it('falha sem REDIS_URL', () => {
    expect(() => redisUrl({})).toThrow(/REDIS_URL/);
  });

  it('rejeita esquema inválido', () => {
    expect(() => redisUrl({ REDIS_URL: 'http://localhost:6379' })).toThrow(
      /REDIS_URL/,
    );
  });

  it('aceita redis:// em desenvolvimento', () => {
    expect(redisUrl({ REDIS_URL: 'redis://redis:6379' })).toBe(
      'redis://redis:6379',
    );
  });

  it('exige TLS e senha em produção', () => {
    expect(() =>
      redisUrl({
        NODE_ENV: 'production',
        REDIS_URL: 'redis://user:pass@redis:6379',
      }),
    ).toThrow(/TLS/);

    expect(() =>
      redisUrl({ NODE_ENV: 'production', REDIS_URL: 'rediss://redis:6379' }),
    ).toThrow(/senha/);

    expect(
      redisUrl({
        NODE_ENV: 'production',
        REDIS_URL: 'rediss://user:pass@redis:6379',
      }),
    ).toBe('rediss://user:pass@redis:6379');
  });

  it('configura a conexão do BullMQ sem limite de tentativas por comando', () => {
    const connection = bullConnection({ REDIS_URL: 'redis://redis:6379' });

    expect(connection.url).toBe('redis://redis:6379');
    expect(connection.maxRetriesPerRequest).toBeNull();
  });
});

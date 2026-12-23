import { ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import { HealthController } from './health.controller.js';

function makeController(options: {
  query?: () => Promise<unknown>;
  ping?: () => Promise<unknown>;
} = {}) {
  const dataSource = {
    query: vi.fn(options.query ?? (async () => [{ '?column?': 1 }])),
  };
  const redis = {
    client: { ping: vi.fn(options.ping ?? (async () => 'PONG')) },
  };

  return {
    controller: new HealthController(dataSource as never, redis as never),
    dataSource,
    redis,
  };
}

describe('HealthController', () => {
  it('liveness responde fixo sem dependências', () => {
    const { controller, dataSource, redis } = makeController();

    expect(controller.live()).toEqual({ status: 'ok' });
    expect(dataSource.query).not.toHaveBeenCalled();
    expect(redis.client.ping).not.toHaveBeenCalled();
  });

  it('readiness verifica Postgres e Redis sem expor detalhes', async () => {
    const { controller } = makeController();

    await expect(controller.ready()).resolves.toEqual({ status: 'ok' });
  });

  it('readiness devolve 503 genérico quando Postgres ou Redis falham', async () => {
    for (const options of [
      {
        query: async () => {
          throw new Error('connect ECONNREFUSED 10.0.0.5:5432');
        },
      },
      {
        ping: async () => {
          throw new Error('Redis connection lost');
        },
      },
    ]) {
      const { controller } = makeController(options);

      await expect(controller.ready()).rejects.toSatisfy((error: unknown) => {
        if (!(error instanceof ServiceUnavailableException)) return false;

        const body = JSON.stringify(error.getResponse());

        return (
          error.getStatus() === 503 &&
          !body.includes('ECONNREFUSED') &&
          !body.includes('10.0.0.5') &&
          !body.includes('Redis') &&
          !body.includes('version') &&
          !body.includes('stack')
        );
      });
    }
  });
});

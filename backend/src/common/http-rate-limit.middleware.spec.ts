import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RateLimitService } from './rate-limit.service.js';
import {
  createHttpRateLimitMiddleware,
  rateLimitUnavailablePolicy,
} from './http-rate-limit.middleware.js';

const previousSecret = process.env.JWT_ACCESS_SECRET;
const envBackup: Record<string, string | undefined> = {};

beforeEach(() => {
  process.env.JWT_ACCESS_SECRET = 'x'.repeat(48);
});

afterEach(() => {
  if (previousSecret === undefined) delete process.env.JWT_ACCESS_SECRET;
  else process.env.JWT_ACCESS_SECRET = previousSecret;

  for (const [key, value] of Object.entries(envBackup)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
    delete envBackup[key];
  }
  vi.restoreAllMocks();
});

function setEnv(name: string, value: string): void {
  if (!(name in envBackup)) envBackup[name] = process.env[name];
  process.env[name] = value;
}

function makeSharedRedis() {
  const counters = new Map<string, { count: number; resetAt: number }>();

  return {
    client: {
      eval: vi.fn(
        async (_script: string, numKeys: number, ...args: string[]) => {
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
      ),
    },
  };
}

function buildApp(
  rateLimit: RateLimitService,
  trustProxy = false,
): express.Express {
  const app = express();

  if (trustProxy) app.set('trust proxy', 1);

  app.use(createHttpRateLimitMiddleware(rateLimit));
  app.get('/products', (_req, res) => {
    res.json({ ok: true });
  });
  app.post('/auth/login', (_req, res) => {
    res.json({ ok: true });
  });
  app.get('/health/live', (_req, res) => {
    res.json({ status: 'ok' });
  });

  return app;
}

describe('HTTP rate limit middleware', () => {
  it('estoura o limite por IP com 429, Retry-After e Cache-Control no-store', async () => {
    setEnv('RL_IP_LIMIT', '1');
    setEnv('RL_IP_BURST_LIMIT', '100');
    const rateLimit = new RateLimitService(makeSharedRedis() as never);
    const app = buildApp(rateLimit);

    await request(app).get('/products').expect(200);

    const blocked = await request(app).get('/products').expect(429);

    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    expect(blocked.headers['cache-control']).toBe('no-store');
    expect(blocked.body.message).toBe(
      'Muitas tentativas. Tente novamente mais tarde.',
    );
  });

  it('X-Forwarded-For forjado não muda o bucket sem proxy confiável', async () => {
    setEnv('RL_IP_LIMIT', '1');
    setEnv('RL_IP_BURST_LIMIT', '100');
    const app = buildApp(new RateLimitService(makeSharedRedis() as never));

    await request(app)
      .get('/products')
      .set('X-Forwarded-For', '203.0.113.10')
      .expect(200);
    await request(app)
      .get('/products')
      .set('X-Forwarded-For', '203.0.113.99')
      .expect(429);
  });

  it('usa o IP do X-Forwarded-For quando há proxy confiável configurado', async () => {
    setEnv('RL_IP_LIMIT', '1');
    setEnv('RL_IP_BURST_LIMIT', '100');
    const app = buildApp(
      new RateLimitService(makeSharedRedis() as never),
      true,
    );

    await request(app)
      .get('/products')
      .set('X-Forwarded-For', '203.0.113.10')
      .expect(200);
    await request(app)
      .get('/products')
      .set('X-Forwarded-For', '203.0.113.99')
      .expect(200);
    await request(app)
      .get('/products')
      .set('X-Forwarded-For', '203.0.113.10')
      .expect(429);
  });

  it('GET público segue com limitador local quando o Redis cai', async () => {
    const failing = {
      client: {
        eval: vi.fn(async () => {
          throw new Error('Redis down');
        }),
      },
    };
    const app = buildApp(new RateLimitService(failing as never));

    const response = await request(app).get('/products').expect(200);

    expect(response.body).toEqual({ ok: true });
  });

  it('rota sensível falha fechado com 503 quando o Redis cai', async () => {
    const failing = {
      client: {
        eval: vi.fn(async () => {
          throw new Error('Redis down');
        }),
      },
    };
    const app = buildApp(new RateLimitService(failing as never));

    const response = await request(app).post('/auth/login').expect(503);

    expect(response.body.message).toBe(
      'Serviço temporariamente indisponível. Tente novamente.',
    );
  });

  it('libera health sem rate limit e classifica políticas por rota', async () => {
    const app = buildApp(new RateLimitService(makeSharedRedis() as never));

    await request(app).get('/health/live').expect(200);
    expect(rateLimitUnavailablePolicy('GET', '/products')).toBe('local');
    expect(rateLimitUnavailablePolicy('POST', '/products/calca/view')).toBe(
      'local',
    );
    expect(rateLimitUnavailablePolicy('POST', '/auth/login')).toBe('closed');
    expect(rateLimitUnavailablePolicy('PATCH', '/auth/password')).toBe(
      'closed',
    );
    expect(rateLimitUnavailablePolicy('GET', '/admin/products')).toBe('closed');
    expect(rateLimitUnavailablePolicy('GET', '/cart')).toBe('closed');
    expect(rateLimitUnavailablePolicy('OPTIONS', '/auth/login')).toBe('local');
  });
});

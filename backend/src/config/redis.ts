import type { RedisOptions } from 'bullmq';

/**
 * Reads and validates REDIS_URL. Production requires TLS and a password so the
 * queue data is never sent in clear text or left open.
 */
export function redisUrl(env: NodeJS.ProcessEnv = process.env): string {
  const value = env.REDIS_URL?.trim();

  if (!value) {
    throw new Error(
      'Variável de ambiente REDIS_URL não definida. Copie backend/.env.example para backend/.env e preencha.',
    );
  }

  let parsed: URL;

  try {
    parsed = new URL(value);
  } catch {
    throw new Error('REDIS_URL inválida. Use o formato redis://host:porta.');
  }

  if (parsed.protocol !== 'redis:' && parsed.protocol !== 'rediss:') {
    throw new Error('REDIS_URL inválida. Use redis:// ou rediss://.');
  }

  if (env.NODE_ENV === 'production') {
    if (parsed.protocol !== 'rediss:') {
      throw new Error('REDIS_URL deve usar TLS (rediss://) em produção.');
    }

    if (!parsed.password) {
      throw new Error('REDIS_URL deve incluir senha em produção.');
    }
  }

  return value;
}

/**
 * BullMQ connection options. `maxRetriesPerRequest: null` is required by
 * BullMQ workers so blocking commands survive reconnects.
 */
export function bullConnection(
  env: NodeJS.ProcessEnv = process.env,
): RedisOptions {
  return {
    url: redisUrl(env),
    maxRetriesPerRequest: null,
  };
}

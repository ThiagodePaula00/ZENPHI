import { describe, expect, it } from 'vitest';

import { validateRuntimeConfig } from './runtime-config.js';

const base: NodeJS.ProcessEnv = {
  NODE_ENV: 'development',
  POSTGRES_HOST: 'db',
  POSTGRES_USER: 'zenphi',
  POSTGRES_PASSWORD: 'secret-value',
  POSTGRES_DB: 'zenphi',
  JWT_ACCESS_SECRET: 's'.repeat(48),
  FRONTEND_URL: 'http://localhost:3003',
  CORS_WHITELIST: 'http://localhost:3003',
  TRUST_PROXY_HOPS: '0',
  REDIS_URL: 'redis://localhost:6379',
};

const production: NodeJS.ProcessEnv = {
  ...base,
  NODE_ENV: 'production',
  FRONTEND_URL: 'https://zenphi.example',
  CORS_WHITELIST: 'https://zenphi.example',
  REDIS_URL: 'rediss://user:pass@redis.example:6379',
  PAYMENT_PROVIDER: 'mercadopago',
  MP_ACCESS_TOKEN: 'APP_USR-test-token',
  MP_WEBHOOK_SECRET: 'w'.repeat(48),
};

describe('validateRuntimeConfig', () => {
  it('aceita configuração de desenvolvimento e produção válida', () => {
    expect(() => validateRuntimeConfig(base)).not.toThrow();
    expect(() => validateRuntimeConfig(production)).not.toThrow();
  });

  it('falha indicando o nome da variável obrigatória ausente', () => {
    const env = { ...base };
    delete env.POSTGRES_HOST;

    expect(() => validateRuntimeConfig(env)).toThrow(/POSTGRES_HOST/);
  });

  it('falha com segredo curto sem imprimir o valor', () => {
    const env = { ...base, JWT_ACCESS_SECRET: 'short-secret-value' };

    let message = '';

    try {
      validateRuntimeConfig(env);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }

    expect(message).toContain('JWT_ACCESS_SECRET');
    expect(message).not.toContain('short-secret-value');
    expect(message).not.toContain('secret-value');
  });

  it('recusa FIRST_USER_IS_ADMIN=true em produção', () => {
    expect(() =>
      validateRuntimeConfig({ ...production, FIRST_USER_IS_ADMIN: 'true' }),
    ).toThrow(/FIRST_USER_IS_ADMIN/);
    expect(() =>
      validateRuntimeConfig({ ...base, FIRST_USER_IS_ADMIN: 'true' }),
    ).not.toThrow();
  });

  it('exige FRONTEND_URL https e CORS_WHITELIST em produção', () => {
    expect(() =>
      validateRuntimeConfig({
        ...production,
        FRONTEND_URL: 'http://zenphi.example',
      }),
    ).toThrow(/FRONTEND_URL/);
    expect(() =>
      validateRuntimeConfig({ ...production, CORS_WHITELIST: '' }),
    ).toThrow(/CORS_WHITELIST/);
  });

  it('exige Mercado Pago com chaves em produção', () => {
    expect(() =>
      validateRuntimeConfig({ ...production, PAYMENT_PROVIDER: 'simulated' }),
    ).toThrow(/PAYMENT_PROVIDER/);
    expect(() =>
      validateRuntimeConfig({ ...production, MP_ACCESS_TOKEN: '' }),
    ).toThrow(/MP_ACCESS_TOKEN/);
    expect(() =>
      validateRuntimeConfig({ ...production, MP_WEBHOOK_SECRET: 'short' }),
    ).toThrow(/MP_WEBHOOK_SECRET/);
    expect(() =>
      validateRuntimeConfig({ ...base, PAYMENT_PROVIDER: 'other' }),
    ).toThrow(/PAYMENT_PROVIDER/);
    expect(() =>
      validateRuntimeConfig({ ...base, PAYMENT_PROVIDER: 'mercadopago' }),
    ).toThrow(/MP_ACCESS_TOKEN/);
  });

  it('valida TRUST_PROXY_HOPS entre 0 e 5', () => {
    expect(() =>
      validateRuntimeConfig({ ...base, TRUST_PROXY_HOPS: '6' }),
    ).toThrow(/TRUST_PROXY_HOPS/);
    expect(() =>
      validateRuntimeConfig({ ...base, TRUST_PROXY_HOPS: 'abc' }),
    ).toThrow(/TRUST_PROXY_HOPS/);
    expect(() =>
      validateRuntimeConfig({ ...base, TRUST_PROXY_HOPS: '2' }),
    ).not.toThrow();
  });
});

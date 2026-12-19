import { describe, expect, it } from 'vitest';

import { emailConfig, frontendUrl } from './email.js';

const base = { FRONTEND_URL: 'http://localhost:3003' };

describe('email config', () => {
  it('usa o remetente de teste e ignora redirect em produção mal configurada', () => {
    const config = emailConfig({
      ...base,
      NODE_ENV: 'development',
      EMAIL_TEST_RECIPIENT: 'owner@example.com',
    });

    expect(config.production).toBe(false);
    expect(config.from).toContain('onboarding@resend.dev');
    expect(config.testRecipient).toBe('owner@example.com');
    expect(config.apiKey).toBeNull();
  });

  it('exige chave e domínio verificado em produção', () => {
    expect(() =>
      emailConfig({
        NODE_ENV: 'production',
        FRONTEND_URL: 'https://zenphi.example.com',
        EMAIL_FROM: 'ZENφ <onboarding@resend.dev>',
      }),
    ).toThrow(/RESEND_API_KEY/);

    expect(() =>
      emailConfig({
        NODE_ENV: 'production',
        FRONTEND_URL: 'https://zenphi.example.com',
        RESEND_API_KEY: 're_test',
        EMAIL_FROM: 'ZENφ <onboarding@resend.dev>',
      }),
    ).toThrow(/resend\.dev/);

    const config = emailConfig({
      NODE_ENV: 'production',
      FRONTEND_URL: 'https://zenphi.example.com/',
      RESEND_API_KEY: 're_test',
      EMAIL_FROM: 'ZENφ <contato@zenphi.example.com>',
      EMAIL_TEST_RECIPIENT: 'owner@example.com',
    });

    expect(config.production).toBe(true);
    expect(config.testRecipient).toBeNull();
    expect(config.from).toBe('ZENφ <contato@zenphi.example.com>');
  });

  it('exige FRONTEND_URL fixa e https em produção', () => {
    expect(() => frontendUrl({})).toThrow(/FRONTEND_URL/);
    expect(() => frontendUrl({ FRONTEND_URL: 'javascript:alert(1)' })).toThrow(
      /FRONTEND_URL/,
    );
    expect(() =>
      frontendUrl({ NODE_ENV: 'production', FRONTEND_URL: 'http://zenphi.example.com' }),
    ).toThrow(/https/);
    expect(frontendUrl({ FRONTEND_URL: 'http://localhost:3003/' })).toBe(
      'http://localhost:3003',
    );
  });

  it('rejeita EMAIL_FROM e EMAIL_TEST_RECIPIENT inválidos', () => {
    expect(() =>
      emailConfig({ ...base, EMAIL_FROM: 'ZENφ <invalido>' }),
    ).toThrow(/EMAIL_FROM/);
    expect(() =>
      emailConfig({
        ...base,
        EMAIL_FROM: 'ZENφ <a@b.com>\r\nBcc: x@y.com',
      }),
    ).toThrow(/EMAIL_FROM/);
    expect(() =>
      emailConfig({ ...base, EMAIL_TEST_RECIPIENT: 'nao-e-email' }),
    ).toThrow(/EMAIL_TEST_RECIPIENT/);
  });
});

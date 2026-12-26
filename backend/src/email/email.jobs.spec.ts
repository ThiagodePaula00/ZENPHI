import { describe, expect, it } from 'vitest';

import {
  buildJobId,
  isEmailJobName,
  validateEmailJobPayload,
} from './email.jobs.js';

const UUID = '8cb5572c-deb9-4e66-b596-ff705f5acc0b';

describe('email jobs', () => {
  it('aceita apenas nomes da allowlist', () => {
    expect(isEmailJobName('verify-email')).toBe(true);
    expect(isEmailJobName('account-delete')).toBe(false);
    expect(isEmailJobName('__proto__')).toBe(false);
  });

  it('valida payload por tipo: só chaves permitidas, UUIDs válidos, sem aninhamento', () => {
    expect(
      validateEmailJobPayload('verify-email', {
        userId: UUID,
        authTokenId: UUID,
      }),
    ).toEqual({ userId: UUID, authTokenId: UUID });

    expect(
      validateEmailJobPayload('verify-email', {
        userId: UUID,
        authTokenId: UUID,
        extra: 'x',
      }),
    ).toBeNull();
    expect(
      validateEmailJobPayload('verify-email', {
        userId: UUID,
        authTokenId: 'not-a-uuid',
      }),
    ).toBeNull();
    expect(
      validateEmailJobPayload('verify-email', { userId: { nested: true } }),
    ).toBeNull();
    expect(validateEmailJobPayload('verify-email', {})).toBeNull();
    expect(validateEmailJobPayload('verify-email', null)).toBeNull();
    expect(
      validateEmailJobPayload('verify-email', [UUID, UUID]),
    ).toBeNull();
  });

  it('rejeita token, e-mail e link como campos do payload', () => {
    for (const key of ['token', 'email', 'link', 'html', 'subject']) {
      expect(
        validateEmailJobPayload('verify-email', {
          userId: UUID,
          [key]: 'x',
        }),
      ).toBeNull();
    }
  });

  it('aceita payload de decisão de devolução apenas com returnId UUID', () => {
    expect(
      validateEmailJobPayload('return-approved', { returnId: UUID }),
    ).toEqual({ returnId: UUID });
    expect(
      validateEmailJobPayload('return-rejected', { returnId: UUID }),
    ).toEqual({ returnId: UUID });
    expect(
      validateEmailJobPayload('return-approved', { returnId: 'bad' }),
    ).toBeNull();
  });

  it('monta jobId determinístico sem dois-pontos e não numérico', () => {
    expect(buildJobId('email-verify', UUID)).toBe(`email-verify-${UUID}`);
    expect(() => buildJobId('a:b')).toThrow();
    expect(() => buildJobId('12345')).toThrow();
    expect(() => buildJobId('a b')).toThrow();
    expect(() => buildJobId('')).toThrow();
  });
});

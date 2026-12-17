import { afterEach, describe, expect, it } from 'vitest';

import { TokenService } from './token.service.js';

const previousSecret = process.env.JWT_ACCESS_SECRET;

afterEach(() => {
  if (previousSecret === undefined) delete process.env.JWT_ACCESS_SECRET;
  else process.env.JWT_ACCESS_SECRET = previousSecret;
});

describe('TokenService', () => {
  it('falha sem segredo forte', () => {
    process.env.JWT_ACCESS_SECRET = 'curto';

    expect(() => new TokenService()).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('assina e valida o access token com sub, role e ver', async () => {
    process.env.JWT_ACCESS_SECRET = 'x'.repeat(48);

    const tokens = new TokenService();
    const user = {
      id: '8cb5572c-deb9-4e66-b596-ff705f5acc0b',
      role: 'admin' as const,
      tokenVersion: 3,
    };
    const token = await tokens.signAccessToken(user);
    const payload = await tokens.verifyAccessToken(token);

    expect(payload).toEqual({ sub: user.id, role: 'admin', ver: 3 });
  });

  it('rejeita token adulterado e vazio', async () => {
    process.env.JWT_ACCESS_SECRET = 'x'.repeat(48);

    const tokens = new TokenService();
    const token = await tokens.signAccessToken({
      id: '8cb5572c-deb9-4e66-b596-ff705f5acc0b',
      role: 'user',
      tokenVersion: 0,
    });

    expect(await tokens.verifyAccessToken(`${token}tampered`)).toBeNull();
    expect(await tokens.verifyAccessToken('')).toBeNull();
  });

  it('rejeita token assinado com outro segredo', async () => {
    process.env.JWT_ACCESS_SECRET = 'x'.repeat(48);
    const tokens = new TokenService();
    const token = await tokens.signAccessToken({
      id: '8cb5572c-deb9-4e66-b596-ff705f5acc0b',
      role: 'user',
      tokenVersion: 0,
    });

    process.env.JWT_ACCESS_SECRET = 'y'.repeat(48);
    const other = new TokenService();

    expect(await other.verifyAccessToken(token)).toBeNull();
  });

  it('gera refresh token opaco e guarda só o hash', () => {
    process.env.JWT_ACCESS_SECRET = 'x'.repeat(48);
    const tokens = new TokenService();
    const token = tokens.generateRefreshToken();
    const hash = tokens.hashRefreshToken(token);

    expect(token).not.toBe(hash);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(tokens.generateRefreshToken()).not.toBe(token);
  });
});

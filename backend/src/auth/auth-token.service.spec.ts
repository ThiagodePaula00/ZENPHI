import { describe, expect, it, vi } from 'vitest';

import {
  AUTH_TOKEN_TTL_SECONDS,
  AuthTokenService,
  expiryFor,
} from './auth-token.service.js';

const UUID = '8cb5572c-deb9-4e66-b596-ff705f5acc0b';

function makeEvents() {
  return { record: vi.fn().mockResolvedValue(undefined) };
}

describe('AuthTokenService', () => {
  it('gera token CSPRNG de 32 bytes em base64url e guarda só o hash SHA-256', () => {
    const service = new AuthTokenService({} as never, makeEvents() as never);
    const a = service.generateToken();
    const b = service.generateToken();
    const hash = service.hashToken(a);

    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(a, 'base64url')).toHaveLength(32);
    expect(a).not.toBe(b);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hash).not.toContain(a);
  });

  it('define validade por tipo de token', () => {
    expect(AUTH_TOKEN_TTL_SECONDS.verify_email).toBe(24 * 3600);
    expect(AUTH_TOKEN_TTL_SECONDS.email_change).toBe(3600);
    expect(AUTH_TOKEN_TTL_SECONDS.password_reset).toBe(3600);
    expect(AUTH_TOKEN_TTL_SECONDS.account_delete_confirm).toBe(3600);
    const now = new Date('2026-01-01T00:00:00.000Z');

    expect(expiryFor('verify_email', now).toISOString()).toBe(
      '2026-01-02T00:00:00.000Z',
    );
  });

  it('prepareDelivery grava apenas hash, invalida tokens anteriores e é idempotente por id', async () => {
    const queries: { sql: string; params: unknown[] }[] = [];
    let existing: unknown[] = [];
    const manager = {
      query: vi.fn(async (sql: string, params: unknown[]) => {
        queries.push({ sql, params });
        if (sql.includes('INSERT INTO auth_tokens')) return [{ id: UUID }];
        return [];
      }),
    };
    const dataSource = {
      query: vi.fn(async () => existing),
      transaction: vi.fn(async (cb: (m: typeof manager) => Promise<void>) =>
        cb(manager),
      ),
    };
    const events = makeEvents();
    const service = new AuthTokenService(dataSource as never, events as never);
    const expiresAt = new Date(Date.now() + 3600_000);

    const token = await service.prepareDelivery({
      id: UUID,
      userId: UUID,
      type: 'verify_email',
      targetEmail: 'user@example.com',
      expiresAt,
    });

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const insert = queries.find((q) => q.sql.includes('INSERT INTO auth_tokens'));
    expect(insert?.params[3]).toBe(service.hashToken(token as string));
    expect(insert?.params[3]).not.toBe(token);
    expect(
      queries.some((q) => q.sql.includes('UPDATE auth_tokens SET used_at = now()')),
    ).toBe(true);
    expect(events.record).toHaveBeenCalledWith('token_issued', UUID);

    existing = [{ id: UUID }];
    const second = await service.prepareDelivery({
      id: UUID,
      userId: UUID,
      type: 'verify_email',
      expiresAt,
    });

    expect(second).toBeNull();
  });

  it('consome token com UPDATE condicional de uso único e expiração', async () => {
    const manager = {
      query: vi.fn(async () => [
        [{ id: 'token-id', userId: UUID, targetEmail: 'a@b.com' }],
        1,
      ]),
    };
    const service = new AuthTokenService({} as never, makeEvents() as never);
    const result = await service.consumeWithManager(
      manager as never,
      'raw-token',
      'email_change',
    );

    const sql = (manager.query.mock.calls[0] as unknown[])[0] as string;
    const params = (manager.query.mock.calls[0] as unknown[])[1] as unknown[];

    expect(sql).toContain('used_at IS NULL');
    expect(sql).toContain('expires_at > now()');
    expect(sql).toContain('RETURNING');
    expect(params[1]).toBe('email_change');
    expect(params[0]).toBe(service.hashToken('raw-token'));
    expect(params[0]).not.toBe('raw-token');
    expect(result).toEqual({
      id: 'token-id',
      userId: UUID,
      targetEmail: 'a@b.com',
    });
  });

  it('retorna null quando o UPDATE condicional não encontra token', async () => {
    const manager = { query: vi.fn(async () => [[], 0]) };
    const service = new AuthTokenService({} as never, makeEvents() as never);

    await expect(
      service.consumeWithManager(manager as never, 'raw-token', 'verify_email'),
    ).resolves.toBeNull();
  });
});

import { describe, expect, it, vi } from 'vitest';

import { AgentSessionService } from './agent-session.service.js';

function makeSession() {
  const values = new Map<string, string>();
  const client = {
    incr: vi.fn(async (key: string) => {
      const next = Number(values.get(key) ?? 0) + 1;
      values.set(key, String(next));
      return next;
    }),
    expire: vi.fn().mockResolvedValue(1),
    get: vi.fn(async (key: string) => values.get(key) ?? null),
    set: vi.fn(async (key: string, value: string) => {
      values.set(key, value);
      return "OK";
    }),
    del: vi.fn(async (...keys: string[]) => {
      keys.forEach((key) => values.delete(key));
      return keys.length;
    }),
  };
  const rateLimit = {
    hash: vi.fn((value: string) => `hash-${value.replace(/[^a-z0-9]/gi, '_')}`),
    enforce: vi.fn().mockResolvedValue(undefined),
  };
  const service = new AgentSessionService(
    { client } as never,
    rateLimit as never,
  );

  return { service, client, rateLimit };
}

describe('AgentSessionService', () => {
  it('permite 15 mensagens e bloqueia a 16ª na mesma sessão', async () => {
    const { service } = makeSession();

    for (let index = 1; index <= 15; index += 1) {
      await expect(service.consumeTurn('user-1', 'session-a')).resolves.toEqual({
        allowed: true,
        remainingTurns: 15 - index,
      });
    }

    await expect(service.consumeTurn('user-1', 'session-a')).resolves.toEqual({
      allowed: false,
      remainingTurns: 0,
    });
  });

  it('isola o contador entre usuários e sessões', async () => {
    const { service } = makeSession();

    await service.consumeTurn('user-1', 'session-a');
    await expect(service.consumeTurn('user-2', 'session-a')).resolves.toEqual({
      allowed: true,
      remainingTurns: 14,
    });
    await expect(service.consumeTurn('user-1', 'session-b')).resolves.toEqual({
      allowed: true,
      remainingTurns: 14,
    });
  });

  it('mantém apenas as últimas 4 mensagens do histórico', async () => {
    const { service } = makeSession();

    await service.appendHistory('user-1', 'session-a', 'u1', 'm1');
    await service.appendHistory('user-1', 'session-a', 'u2', 'm2');
    await service.appendHistory('user-1', 'session-a', 'u3', 'm3');

    await expect(service.getHistory('user-1', 'session-a')).resolves.toEqual([
      { role: 'user', text: 'u2' },
      { role: 'model', text: 'm2' },
      { role: 'user', text: 'u3' },
      { role: 'model', text: 'm3' },
    ]);
  });

  it('apaga apenas o histórico e os turnos da própria sessão do usuário', async () => {
    const { service, client } = makeSession();

    await service.consumeTurn('user-1', 'session-a');
    await service.appendHistory('user-1', 'session-a', 'u1', 'm1');
    await service.consumeTurn('user-1', 'session-b');
    await service.appendHistory('user-1', 'session-b', 'u2', 'm2');
    await service.deleteSession('user-1', 'session-a');

    await expect(service.getHistory('user-1', 'session-a')).resolves.toEqual([]);
    await expect(service.getHistory('user-1', 'session-b')).resolves.toHaveLength(2);
    await expect(service.consumeTurn('user-1', 'session-a')).resolves.toEqual({
      allowed: true,
      remainingTurns: 14,
    });
    expect(client.del).toHaveBeenCalledWith(
      'zenphi:v1:agent:hash-user_1_session_a:history',
      'zenphi:v1:agent:hash-user_1_session_a:turns',
    );
  });

  it('aplica rate limit por sessão e teto diário por usuário', async () => {
    const { service, rateLimit } = makeSession();

    await service.enforceLimits('user-1', 'session-a');

    const rules = rateLimit.enforce.mock.calls[0][0] as {
      scope: string;
      identifier: string;
    }[];
    expect(rules.map((rule) => rule.scope)).toEqual([
      'agent-session-min',
      'agent-user-day',
    ]);
    expect(rules[0].identifier).toBe('user-1:session-a');
    expect(rules[1].identifier).toBe('user-1');
  });
});

import {
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import { AccountDeletionService } from './account-deletion.service.js';

const USER_ID = '8cb5572c-deb9-4e66-b596-ff705f5acc0b';
const DELETION_ID = '1cb5572c-deb9-4e66-b596-ff705f5acc0c';

function makeService(overrides: {
  openOrders?: boolean;
  deletion?: Record<string, unknown> | null;
  user?: Record<string, unknown> | null;
  consumed?: Record<string, unknown> | null;
  currentDeletion?: Record<string, unknown> | null;
}) {
  const transaction = vi.fn(
    async (cb: (manager: unknown) => Promise<unknown>) =>
      cb({
        query: vi.fn(async (sql: string) =>
          overrides.currentDeletion && sql.includes('FROM account_deletions')
            ? [overrides.currentDeletion]
            : [],
        ),
      }),
  );
  const dataSource = {
    query: vi.fn(async (sql: string) => {
      if (sql.includes('FROM users')) return overrides.user ? [overrides.user] : [];
      if (sql.includes('FROM account_deletions'))
        return overrides.deletion ? [overrides.deletion] : [];
      return [];
    }),
    transaction,
    getRepository: vi.fn(() => ({
      findOne: vi.fn().mockResolvedValue(overrides.user ?? null),
    })),
  };
  const authService = {
    verifyAccountPassword: vi.fn().mockResolvedValue(undefined),
  };
  const tokens = {
    consumeWithManager: vi
      .fn()
      .mockResolvedValue(overrides.consumed === undefined ? null : overrides.consumed),
    invalidateForUser: vi.fn().mockResolvedValue(undefined),
    recordRejected: vi.fn().mockResolvedValue(undefined),
    newTokenId: vi.fn(() => 'token-id'),
  };
  const rateLimiter = {
    enforce: vi.fn().mockResolvedValue(undefined),
    enforceTokenAttempts: vi.fn().mockResolvedValue(undefined),
  };
  const events = { record: vi.fn().mockResolvedValue(undefined) };
  const openOrders = {
    hasOpenOrders: vi.fn().mockResolvedValue(Boolean(overrides.openOrders)),
  };
  const emailQueue = {
    enqueue: vi.fn().mockResolvedValue({}),
    enqueueAccountDeletion: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn().mockResolvedValue(undefined),
  };
  const email = { send: vi.fn().mockResolvedValue('sent') };
  const tokenService = { verifyAccessToken: vi.fn() };
  const redis = { client: { del: vi.fn().mockResolvedValue(1) } };

  return {
    service: new AccountDeletionService(
      dataSource as never,
      authService as never,
      tokens as never,
      rateLimiter as never,
      events as never,
      openOrders as never,
      emailQueue as never,
      email as never,
      tokenService as never,
      redis as never,
    ),
    dataSource,
    transaction,
    authService,
    tokens,
    rateLimiter,
    events,
    openOrders,
    emailQueue,
    email,
    redis,
  };
}

describe('AccountDeletionService', () => {
  it('bloqueia a solicitação quando há pedidos em aberto, sem alterar dados', async () => {
    const { service, transaction, emailQueue, events } = makeService({
      openOrders: true,
      user: { id: USER_ID, email: 'a@example.com', name: 'Ana' },
    });

    await expect(
      service.requestDeletion(USER_ID, { password: 'senha' }, '127.0.0.1'),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(transaction).not.toHaveBeenCalled();
    expect(emailQueue.enqueue).not.toHaveBeenCalled();
    expect(events.record).not.toHaveBeenCalledWith(
      'deletion_requested',
      expect.anything(),
    );
  });

  it('exige senha na solicitação', async () => {
    const { service, authService, transaction } = makeService({
      user: { id: USER_ID, email: 'a@example.com', name: 'Ana' },
    });
    authService.verifyAccountPassword.mockRejectedValue(
      new BadRequestException('Senha atual incorreta.'),
    );

    await expect(
      service.requestDeletion(USER_ID, { password: 'errada' }, '127.0.0.1'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('rejeita token inválido de cancelamento com erro genérico', async () => {
    const { service, tokens } = makeService({ consumed: null });

    await expect(
      service.cancelDeletionByToken('token-invalido-qualquer', '127.0.0.1'),
    ).rejects.toSatisfy(
      (error: unknown) =>
        error instanceof BadRequestException &&
        error.message === 'Link inválido ou expirado.',
    );
    expect(tokens.recordRejected).toHaveBeenCalled();
  });

  it('cancela a exclusão agendada quando o usuário entra na conta', async () => {
    const scheduledFor = new Date(Date.now() + 60_000);
    const { service, transaction, emailQueue, events } = makeService({
      currentDeletion: {
        id: DELETION_ID,
        userId: USER_ID,
        status: 'scheduled',
        scheduledFor,
      },
    });

    await service.cancelOnLogin(USER_ID, '127.0.0.1');

    expect(transaction).toHaveBeenCalled();
    expect(emailQueue.remove).toHaveBeenCalled();
    expect(events.record).toHaveBeenCalledWith(
      'deletion_canceled',
      USER_ID,
      '127.0.0.1',
    );
    expect(emailQueue.enqueue).toHaveBeenCalled();
  });

  it('não falha ao entrar na conta sem exclusão agendada', async () => {
    const { service, emailQueue, events } = makeService({});

    await expect(
      service.cancelOnLogin(USER_ID, '127.0.0.1'),
    ).resolves.toBeUndefined();
    expect(emailQueue.enqueue).not.toHaveBeenCalled();
    expect(events.record).not.toHaveBeenCalled();
  });

  it('job de exclusão não apaga antes do prazo', async () => {
    const { service, transaction, email, redis } = makeService({
      deletion: {
        id: DELETION_ID,
        userId: USER_ID,
        status: 'scheduled',
        scheduledFor: new Date(Date.now() + 60_000),
      },
    });

    await service.executeScheduled(USER_ID, DELETION_ID);

    expect(transaction).not.toHaveBeenCalled();
    expect(email.send).not.toHaveBeenCalled();
    expect(redis.client.del).not.toHaveBeenCalled();
  });

  it('job de exclusão é idempotente: registro já executado ou cancelado não repete nada', async () => {
    for (const status of ['executed', 'canceled', 'pending', 'blocked']) {
      const { service, transaction, email, redis, events } = makeService({
        deletion: {
          id: DELETION_ID,
          userId: USER_ID,
          status,
          scheduledFor: new Date(Date.now() - 60_000),
        },
      });

      await service.executeScheduled(USER_ID, DELETION_ID);

      expect(transaction).not.toHaveBeenCalled();
      expect(email.send).not.toHaveBeenCalled();
      expect(redis.client.del).not.toHaveBeenCalled();
      expect(events.record).not.toHaveBeenCalled();
    }
  });

  it('job de exclusão cancela o agendamento quando há pedido aberto no vencimento', async () => {
    const { service, transaction, emailQueue, email, openOrders } = makeService({
      openOrders: true,
      user: { id: USER_ID, email: 'a@example.com', name: 'Ana' },
      deletion: {
        id: DELETION_ID,
        userId: USER_ID,
        status: 'scheduled',
        scheduledFor: new Date(Date.now() - 60_000),
      },
    });

    await service.executeScheduled(USER_ID, DELETION_ID);

    expect(openOrders.hasOpenOrders).toHaveBeenCalledWith(USER_ID);
    expect(transaction).toHaveBeenCalled();
    expect(emailQueue.enqueueAccountDeletion).not.toHaveBeenCalled();
    expect(email.send).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'account-deletion-blocked' }),
    );
  });

  it('job vencido sem pedidos abertos envia aviso, apaga usuário, mantém auditoria e limpa chave recent', async () => {
    const queries: string[] = [];
    const manager = {
      query: vi.fn(async (sql: string) => {
        queries.push(sql);
        if (sql.includes('SELECT status FROM account_deletions'))
          return [{ status: 'scheduled' }];
        return [];
      }),
    };
    const { service, dataSource, email, redis, events } = makeService({
      user: { id: USER_ID, email: 'a@example.com', name: 'Ana' },
      deletion: {
        id: DELETION_ID,
        userId: USER_ID,
        status: 'scheduled',
        scheduledFor: new Date(Date.now() - 60_000),
      },
    });
    dataSource.transaction.mockImplementation(async (cb: (m: unknown) => Promise<unknown>) =>
      cb(manager),
    );

    await service.executeScheduled(USER_ID, DELETION_ID);

    expect(queries.some((sql) => sql.includes('DELETE FROM users'))).toBe(true);
    expect(
      queries.some(
        (sql) =>
          sql.includes("SET status = 'executed'") &&
          sql.includes('account_deletions'),
      ),
    ).toBe(true);
    expect(redis.client.del).toHaveBeenCalledWith(
      `zenphi:v1:recent:user:${USER_ID}`,
    );
    expect(email.send).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'account-deleted', to: 'a@example.com' }),
    );
    expect(events.record).toHaveBeenCalledWith('deletion_executed', USER_ID);
  });
});

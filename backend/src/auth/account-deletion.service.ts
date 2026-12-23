import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { Request } from 'express';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';

import { envInt } from '../common/rate-limit.service.js';
import { User } from '../database/entities/user.entity.js';
import { accountDeletedTemplate, accountDeletionBlockedTemplate } from '../email/email.templates.js';
import { buildJobId } from '../email/email.jobs.js';
import { EmailQueue } from '../email/email.queue.js';
import { EmailService } from '../email/email.service.js';
import { RedisService } from '../redis/redis.module.js';
import { AuthEmailRateLimiter } from './auth-email-rate-limiter.service.js';
import { AuthEventsService } from './auth-events.service.js';
import { AuthTokenService } from './auth-token.service.js';
import { AuthService } from './auth.service.js';
import { DeleteAccountDto } from './dto/auth.dto.js';
import { OpenOrdersService } from './open-orders.service.js';
import { TokenService } from './token.service.js';

const GRACE_DAYS = 7;
const GENERIC_TOKEN_ERROR = 'Link inválido ou expirado.';
const BLOCKED_MESSAGE =
  'Não é possível excluir ou manter a exclusão da conta enquanto houver pedidos em aberto.';
const DELETE_JOB_PREFIX = 'account-delete';

function accountSensitiveRule(userId: string) {
  return {
    scope: 'account-sensitive-15m',
    identifier: userId,
    limit: envInt(process.env, 'RL_ACCOUNT_SENSITIVE_LIMIT', 10),
    windowSeconds: envInt(
      process.env,
      'RL_ACCOUNT_SENSITIVE_WINDOW_SECONDS',
      900,
    ),
  };
}

type DeletionRow = {
  id: string;
  userId: string;
  status: string;
  scheduledFor: Date | string | null;
};

type CancelResult =
  | { outcome: 'invalid' }
  | {
      outcome: 'canceled';
      userId: string;
      deletionId: string;
      scheduledForMs: number;
    };

@Injectable()
export class AccountDeletionService {
  private readonly logger = new Logger(AccountDeletionService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly authService: AuthService,
    private readonly tokens: AuthTokenService,
    private readonly rateLimiter: AuthEmailRateLimiter,
    private readonly events: AuthEventsService,
    private readonly openOrders: OpenOrdersService,
    private readonly emailQueue: EmailQueue,
    private readonly email: EmailService,
    private readonly tokenService: TokenService,
    private readonly redis: RedisService,
  ) {}

  /** Step 1: password check, open orders check and confirmation e-mail. */
  async requestDeletion(
    userId: string,
    dto: DeleteAccountDto,
    ip: string,
  ): Promise<{ message: string }> {
    await this.rateLimiter.enforce([
      {
        scope: 'delete-request-user-hour',
        identifier: userId,
        limit: 3,
        windowSeconds: 60 * 60,
      },
      accountSensitiveRule(userId),
    ]);

    const user = await this.dataSource
      .getRepository(User)
      .findOne({ where: { id: userId } });

    if (!user) throw new UnauthorizedException('Sessão inválida.');

    await this.authService.verifyAccountPassword(user, dto.password);

    if (await this.openOrders.hasOpenOrders(userId)) {
      throw new ConflictException(BLOCKED_MESSAGE);
    }

    let deletionId = '';

    await this.dataSource.transaction(async (manager) => {
      const active = (await manager.query(
        `SELECT id, status FROM account_deletions
          WHERE user_id = $1 AND status IN ('pending', 'scheduled')
          ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
        [userId],
      )) as { id: string; status: string }[];

      if (active[0]?.status === 'scheduled') {
        throw new ConflictException(
          'A exclusão da sua conta já está agendada. Cancele antes de solicitar novamente.',
        );
      }

      if (active[0]) {
        deletionId = active[0].id;
        await manager.query(
          `UPDATE account_deletions SET requested_at = now(), updated_at = now() WHERE id = $1`,
          [deletionId],
        );
      } else {
        const rows = (await manager.query(
          `INSERT INTO account_deletions (user_id, status, requested_at)
           VALUES ($1, 'pending', now()) RETURNING id`,
          [userId],
        )) as { id: string }[];
        deletionId = rows[0].id;
      }

      await this.tokens.invalidateForUser(
        manager,
        userId,
        'account_delete_confirm',
      );
    });

    await this.events.record('deletion_requested', userId, ip);

    const authTokenId = randomUUID();

    await this.enqueueEmail('account-delete-confirm', { userId, authTokenId }, [
      'email-delete-confirm',
      authTokenId,
    ]);

    return {
      message:
        'Enviamos um link de confirmação para o seu e-mail. Ele vale por 1 hora.',
    };
  }

  /** Step 2: confirm the deletion and schedule it for the grace period. */
  async confirmDeletion(
    token: string,
    ip: string,
  ): Promise<{ scheduledFor: string }> {
    await this.rateLimiter.enforceTokenAttempts(ip, token);

    const result = await this.dataSource.transaction(async (manager) => {
      const consumed = await this.tokens.consumeWithManager(
        manager,
        token,
        'account_delete_confirm',
      );

      if (!consumed) return { outcome: 'invalid' as const };

      const users = (await manager.query(
        `SELECT id FROM users WHERE id = $1`,
        [consumed.userId],
      )) as { id: string }[];

      if (!users[0]) {
        return { outcome: 'invalid' as const, userId: consumed.userId };
      }

      const deletions = (await manager.query(
        `SELECT id, status FROM account_deletions
          WHERE user_id = $1 AND status = 'pending'
          ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
        [consumed.userId],
      )) as { id: string; status: string }[];
      const deletion = deletions[0];

      if (!deletion) {
        return { outcome: 'invalid' as const, userId: consumed.userId };
      }

      if (await this.openOrders.hasOpenOrders(consumed.userId)) {
        await manager.query(
          `UPDATE account_deletions SET status = 'blocked', updated_at = now() WHERE id = $1`,
          [deletion.id],
        );
        await this.tokens.invalidateForUser(
          manager,
          consumed.userId,
          'account_delete_cancel',
        );

        return {
          outcome: 'blocked' as const,
          userId: consumed.userId,
          tokenId: consumed.id,
        };
      }

      const scheduledFor = new Date(
        Date.now() + GRACE_DAYS * 24 * 60 * 60 * 1000,
      );
      const scheduledForMs = scheduledFor.getTime();

      await manager.query(
        `UPDATE account_deletions
            SET status = 'scheduled', confirmed_at = now(), scheduled_for = $1, updated_at = now()
          WHERE id = $2`,
        [scheduledFor, deletion.id],
      );
      await manager.query(
        `UPDATE users SET token_version = token_version + 1, updated_at = now() WHERE id = $1`,
        [consumed.userId],
      );
      await manager.query(
        `UPDATE refresh_tokens SET revoked_at = now()
          WHERE user_id = $1 AND revoked_at IS NULL`,
        [consumed.userId],
      );
      await manager.query(
        `UPDATE auth_tokens SET used_at = now()
          WHERE user_id = $1 AND type = 'account_delete_confirm' AND used_at IS NULL AND id <> $2`,
        [consumed.userId, consumed.id],
      );

      // Critical: schedule the delayed job before committing. If Redis is down
      // the transaction rolls back and the user can try again.
      try {
        await this.emailQueue.enqueueAccountDeletion({
          userId: consumed.userId,
          deletionId: deletion.id,
          jobId: buildJobId(DELETE_JOB_PREFIX, consumed.userId, String(scheduledForMs)),
          delay: Math.max(0, scheduledForMs - Date.now()),
        });
      } catch (error) {
        this.logger.error(
          `Could not schedule account deletion: ${error instanceof Error ? error.name : 'error'}`,
        );
        throw new ServiceUnavailableException(
          'Não foi possível agendar a exclusão agora. Tente novamente.',
        );
      }

      return {
        outcome: 'scheduled' as const,
        userId: consumed.userId,
        tokenId: consumed.id,
        deletionId: deletion.id,
        scheduledFor,
      };
    });

    if (result.outcome === 'invalid') {
      await this.tokens.recordRejected(token, 'account_delete_confirm', ip);
      throw new BadRequestException(GENERIC_TOKEN_ERROR);
    }

    if (result.outcome === 'blocked') {
      await this.events.record('token_consumed', result.userId, ip);
      await this.events.record('deletion_blocked', result.userId, ip);
      throw new ConflictException(BLOCKED_MESSAGE);
    }

    await this.events.record('token_consumed', result.userId, ip);
    await this.events.record('deletion_confirmed', result.userId, ip);

    const authTokenId = randomUUID();
    await this.enqueueEmail(
      'account-deletion-scheduled',
      {
        userId: result.userId,
        authTokenId,
        deletionId: result.deletionId,
      },
      ['email-delete-scheduled', result.deletionId],
    );

    return { scheduledFor: result.scheduledFor.toISOString() };
  }

  /** Cancel with the token from the e-mail (no login needed). */
  async cancelDeletionByToken(
    token: string,
    ip: string,
  ): Promise<{ message: string }> {
    await this.rateLimiter.enforceTokenAttempts(ip, token);

    const result = await this.dataSource.transaction((manager) =>
      this.cancelInTransaction(manager, 'token', token),
    );

    if (result.outcome === 'invalid') {
      await this.tokens.recordRejected(token, 'account_delete_cancel', ip);
      throw new BadRequestException(GENERIC_TOKEN_ERROR);
    }

    if ('tokenId' in result) {
      await this.events.record('token_consumed', result.userId, ip);
    }

    await this.finishCancel(result, ip);

    return { message: 'Exclusão da conta cancelada.' };
  }

  /** A successful login during the grace period keeps the account. */
  async cancelOnLogin(userId: string, ip: string): Promise<void> {
    const result = await this.dataSource.transaction((manager) =>
      this.cancelInTransaction(manager, 'session', userId),
    );

    if (result.outcome === 'invalid') return;

    await this.finishCancel(result, ip);
  }

  /** Cancel from the account panel with the current session. */
  async cancelDeletionForSession(
    request: Request,
    ip: string,
  ): Promise<{ message: string }> {
    const header = request.headers.authorization;

    if (!header?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Sessão inválida.');
    }

    const payload = await this.tokenService.verifyAccessToken(
      header.slice(7).trim(),
    );

    if (!payload) throw new UnauthorizedException('Sessão inválida.');

    const users = (await this.dataSource.query(
      `SELECT id, role, token_version AS "tokenVersion" FROM users WHERE id = $1`,
      [payload.sub],
    )) as { id: string; role: string; tokenVersion: number }[];
    const user = users[0];

    if (
      !user ||
      user.tokenVersion !== payload.ver ||
      user.role !== payload.role
    ) {
      throw new UnauthorizedException('Sessão inválida.');
    }

    await this.rateLimiter.enforce([
      {
        scope: 'delete-cancel-user-hour',
        identifier: user.id,
        limit: 10,
        windowSeconds: 60 * 60,
      },
      accountSensitiveRule(user.id),
    ]);

    const result = await this.dataSource.transaction((manager) =>
      this.cancelInTransaction(manager, 'session', user.id),
    );

    if (result.outcome === 'invalid') {
      throw new ConflictException('Não há exclusão agendada para cancelar.');
    }

    await this.finishCancel(result, ip);

    return { message: 'Exclusão da conta cancelada.' };
  }

  /**
   * Runs when the delayed job is due. Idempotent: a second run does nothing.
   */
  async executeScheduled(userId: string, deletionId: string): Promise<void> {
    const rows = (await this.dataSource.query(
      `SELECT id, user_id AS "userId", status, scheduled_for AS "scheduledFor"
         FROM account_deletions WHERE id = $1`,
      [deletionId],
    )) as DeletionRow[];
    const deletion = rows[0];

    if (!deletion || deletion.userId !== userId) return;
    if (deletion.status !== 'scheduled' || !deletion.scheduledFor) return;
    if (new Date(deletion.scheduledFor).getTime() > Date.now()) return;

    if (await this.openOrders.hasOpenOrders(userId)) {
      await this.dataSource.transaction(async (manager) => {
        await manager.query(
          `UPDATE account_deletions SET status = 'blocked', updated_at = now()
            WHERE id = $1 AND status = 'scheduled'`,
          [deletionId],
        );
        await this.tokens.invalidateForUser(manager, userId, 'account_delete_cancel');
      });

      const user = await this.findUserForEmail(userId);

      if (user) {
        await this.sendDirect(
          user.email,
          accountDeletionBlockedTemplate(user.name),
          buildJobId('email-deletion-blocked', deletionId),
          'account-deletion-blocked',
        );
      }

      await this.events.record('deletion_blocked', userId);
      return;
    }

    const user = await this.findUserForEmail(userId);

    if (!user) {
      // User is already gone (previous run or manual deletion): mark as executed.
      await this.dataSource.query(
        `UPDATE account_deletions
            SET status = 'executed', executed_at = COALESCE(executed_at, now()), updated_at = now()
          WHERE id = $1 AND status = 'scheduled'`,
        [deletionId],
      );
      return;
    }

    // Best-effort final notice before deleting the account.
    await this.sendDirect(
      user.email,
      accountDeletedTemplate(user.name),
      buildJobId('email-account-deleted', deletionId),
      'account-deleted',
    );

    await this.dataSource.transaction(async (manager) => {
      const current = (await manager.query(
        `SELECT status FROM account_deletions WHERE id = $1 FOR UPDATE`,
        [deletionId],
      )) as { status: string }[];

      if (current[0]?.status !== 'scheduled') return;

      // Cascades sessions, cart, favorites and auth tokens.
      await manager.query(`DELETE FROM users WHERE id = $1`, [userId]);
      await manager.query(
        `UPDATE account_deletions
            SET status = 'executed', executed_at = now(), updated_at = now()
          WHERE id = $1`,
        [deletionId],
      );
    });

    try {
      await this.redis.client.del(`zenphi:v1:recent:user:${userId}`);
    } catch (error) {
      this.logger.warn(
        `Could not clear recently viewed key for user=${userId}: ${
          error instanceof Error ? error.name : 'error'
        }`,
      );
    }

    await this.events.record('deletion_executed', userId);
  }

  private async cancelInTransaction(
    manager: {
      query: (sql: string, params: unknown[]) => Promise<unknown>;
    },
    mode: 'token' | 'session',
    identifier: string,
  ): Promise<
    | CancelResult
    | {
        outcome: 'canceled';
        userId: string;
        deletionId: string;
        scheduledForMs: number;
        tokenId?: string;
      }
  > {
    let userId = identifier;
    let consumedTokenId: string | undefined;

    if (mode === 'token') {
      const consumed = await this.tokens.consumeWithManager(
        manager as never,
        identifier,
        'account_delete_cancel',
      );

      if (!consumed) return { outcome: 'invalid' };

      userId = consumed.userId;
      consumedTokenId = consumed.id;
    }

    const rows = (await manager.query(
      `SELECT id, user_id AS "userId", status, scheduled_for AS "scheduledFor"
         FROM account_deletions
        WHERE user_id = $1 AND status = 'scheduled'
        ORDER BY scheduled_for DESC LIMIT 1 FOR UPDATE`,
      [userId],
    )) as DeletionRow[];
    const deletion = rows[0];

    if (
      !deletion ||
      !deletion.scheduledFor ||
      new Date(deletion.scheduledFor).getTime() <= Date.now()
    ) {
      return { outcome: 'invalid' };
    }

    await manager.query(
      `UPDATE account_deletions
          SET status = 'canceled', canceled_at = now(), updated_at = now()
        WHERE id = $1`,
      [deletion.id],
    );
    await manager.query(
      `UPDATE auth_tokens SET used_at = now()
        WHERE user_id = $1 AND type = 'account_delete_cancel' AND used_at IS NULL`,
      [userId],
    );

    return {
      outcome: 'canceled',
      userId,
      deletionId: deletion.id,
      scheduledForMs: new Date(deletion.scheduledFor).getTime(),
      ...(consumedTokenId ? { tokenId: consumedTokenId } : {}),
    };
  }

  private async finishCancel(
    result: {
      userId: string;
      deletionId: string;
      scheduledForMs: number;
    },
    ip: string,
  ): Promise<void> {
    await this.emailQueue.remove(
      buildJobId(DELETE_JOB_PREFIX, result.userId, String(result.scheduledForMs)),
    );
    await this.events.record('deletion_canceled', result.userId, ip);
    await this.enqueueEmail(
      'account-deletion-canceled',
      { userId: result.userId },
      ['email-deletion-canceled', result.deletionId],
    );
  }

  private async findUserForEmail(
    userId: string,
  ): Promise<{ id: string; name: string; email: string } | null> {
    const rows = (await this.dataSource.query(
      `SELECT id, name, email FROM users WHERE id = $1`,
      [userId],
    )) as { id: string; name: string; email: string }[];

    return rows[0] ?? null;
  }

  private async sendDirect(
    to: string,
    template: { subject: string; html: string; text: string },
    idempotencyKey: string,
    event: string,
  ): Promise<void> {
    try {
      await this.email.send({
        to,
        subject: template.subject,
        html: template.html,
        text: template.text,
        idempotencyKey,
        event,
      });
    } catch (error) {
      this.logger.error(
        `Could not send ${event}: ${error instanceof Error ? error.name : 'error'}`,
      );
    }
  }

  private async enqueueEmail(
    name:
      | 'account-delete-confirm'
      | 'account-deletion-scheduled'
      | 'account-deletion-canceled',
    data: Record<string, string>,
    jobIdParts: string[],
  ): Promise<void> {
    try {
      await this.emailQueue.enqueue({
        name,
        data,
        jobId: buildJobId(...jobIdParts),
      });
    } catch (error) {
      this.logger.error(
        `Could not queue ${name}: ${error instanceof Error ? error.name : 'error'}`,
      );
    }
  }
}

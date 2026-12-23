import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomBytes, randomUUID } from 'node:crypto';
import { QueryFailedError } from 'typeorm';
import { DataSource } from 'typeorm';

import { User } from '../database/entities/user.entity.js';
import type { UserRole } from '../database/enums.js';
import { envInt } from '../common/rate-limit.service.js';
import { buildJobId } from '../email/email.jobs.js';
import { EmailQueue } from '../email/email.queue.js';
import { AuthChallengeService } from './challenge.service.js';
import { AuthEmailRateLimiter } from './auth-email-rate-limiter.service.js';
import { AuthEventsService } from './auth-events.service.js';
import { AuthTokenService } from './auth-token.service.js';
import { AuthService } from './auth.service.js';
import {
  ChangeEmailDto,
  ForgotPasswordDto,
  ResetPasswordDto,
} from './dto/auth.dto.js';
import { Argon2Service, validatePassword } from './password.js';

const GENERIC_TOKEN_ERROR = 'Link inválido ou expirado.';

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
const GENERIC_FORGOT_MESSAGE =
  'Se existir uma conta com este e-mail, enviaremos as instruções para redefinir a senha.';

type UserRow = {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  passwordHash: string;
  emailVerifiedAt: Date | string | null;
  pendingEmail: string | null;
};

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof QueryFailedError &&
    (error.driverError as { code?: string } | undefined)?.code === '23505'
  );
}

@Injectable()
export class AuthEmailFlowsService {
  private readonly logger = new Logger(AuthEmailFlowsService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly argon: Argon2Service,
    private readonly authService: AuthService,
    private readonly tokens: AuthTokenService,
    private readonly rateLimiter: AuthEmailRateLimiter,
    private readonly challenges: AuthChallengeService,
    private readonly events: AuthEventsService,
    private readonly emailQueue: EmailQueue,
  ) {}

  async verifyEmail(token: string, ip: string): Promise<{ verified: true }> {
    await this.rateLimiter.enforceTokenAttempts(ip, token);

    const result = await this.dataSource.transaction(async (manager) => {
      const consumed = await this.tokens.consumeWithManager(
        manager,
        token,
        'verify_email',
      );

      if (!consumed) return { outcome: 'invalid' as const };

      const user = await manager.query(
        `SELECT id, email_verified_at AS "emailVerifiedAt" FROM users WHERE id = $1`,
        [consumed.userId],
      ) as { id: string; emailVerifiedAt: Date | string | null }[];
      const row = user[0];

      if (!row) return { outcome: 'invalid' as const, userId: consumed.userId };

      return {
        outcome: 'verified' as const,
        userId: consumed.userId,
        alreadyVerified: Boolean(row.emailVerifiedAt),
        tokenId: consumed.id,
      };
    });

    if (result.outcome === 'invalid') {
      await this.tokens.recordRejected(token, 'verify_email', ip);
      throw new BadRequestException(GENERIC_TOKEN_ERROR);
    }

    await this.events.record('token_consumed', result.userId, ip);

    if (!result.alreadyVerified) {
      await this.dataSource.transaction(async (manager) => {
        await manager.query(
          `UPDATE users SET email_verified_at = now(), updated_at = now() WHERE id = $1`,
          [result.userId],
        );
        await manager.query(
          `UPDATE auth_tokens SET used_at = now()
            WHERE user_id = $1 AND type = 'verify_email' AND used_at IS NULL AND id <> $2`,
          [result.userId, result.tokenId],
        );
      });

      await this.events.record('verification_confirmed', result.userId, ip);
      await this.enqueue('welcome', { userId: result.userId }, [
        'email-welcome',
        result.userId,
      ]);
    }

    return { verified: true };
  }

  async resendVerification(
    userId: string,
    ip: string,
  ): Promise<{ message: string }> {
    await this.rateLimiter.enforce([
      {
        scope: 'resend-user-60s',
        identifier: userId,
        limit: 1,
        windowSeconds: 60,
      },
      {
        scope: 'resend-user-day',
        identifier: userId,
        limit: 5,
        windowSeconds: 24 * 60 * 60,
      },
      {
        scope: 'resend-ip-hour',
        identifier: ip,
        limit: 10,
        windowSeconds: 60 * 60,
      },
    ]);

    const rows = (await this.dataSource.query(
      `SELECT id, email_verified_at AS "emailVerifiedAt" FROM users WHERE id = $1`,
      [userId],
    )) as { id: string; emailVerifiedAt: Date | string | null }[];
    const user = rows[0];

    if (!user) throw new UnauthorizedException('Sessão inválida.');

    if (!user.emailVerifiedAt) {
      const authTokenId = randomUUID();

      await this.enqueue(
        'resend-verification',
        { userId, authTokenId },
        ['email-verify', authTokenId],
      );
    }

    return {
      message:
        'Se o seu e-mail ainda estiver pendente de verificação, enviaremos um novo link.',
    };
  }

  async forgotPassword(
    dto: ForgotPasswordDto,
    ip: string,
  ): Promise<{ message: string }> {
    const email = dto.email.trim().toLowerCase();

    await this.rateLimiter.enforce([
      {
        scope: 'forgot-email-15m',
        identifier: email,
        limit: 3,
        windowSeconds: 15 * 60,
      },
      {
        scope: 'forgot-ip-hour',
        identifier: ip,
        limit: 10,
        windowSeconds: 60 * 60,
      },
    ]);

    const failureCounts = await this.challenges.failures('forgot_password', {
      email,
      ip,
    });
    const failures = Math.max(failureCounts.account, failureCounts.ip);

    await this.authService.applyProgressiveDelay(failures);
    await this.challenges.requireChallenge({
      action: 'forgot_password',
      challengeId: dto.challengeId,
      nonce: dto.nonce,
      ip,
      failures,
    });
    await this.challenges.recordFailure('forgot_password', { email, ip });

    // Same work whether the account exists or not: random bytes + hash.
    const decoy = randomBytes(32).toString('base64url');
    this.tokens.hashToken(decoy);

    const rows = (await this.dataSource.query(
      `SELECT id FROM users WHERE lower(email) = $1 AND email = $1`,
      [email],
    )) as { id: string }[];
    const user = rows[0];

    if (user) {
      const authTokenId = randomUUID();

      await this.enqueue(
        'password-reset',
        { userId: user.id, authTokenId },
        ['email-password-reset', authTokenId],
      );
      await this.events.record('password_reset_requested', user.id, ip);
    }

    return { message: GENERIC_FORGOT_MESSAGE };
  }

  async resetPassword(
    dto: ResetPasswordDto,
    ip: string,
  ): Promise<{ message: string }> {
    await this.rateLimiter.enforceTokenAttempts(ip, dto.token);

    const peek = (await this.dataSource.query(
      `SELECT user_id AS "userId" FROM auth_tokens
        WHERE token_hash = $1 AND type = 'password_reset'
          AND used_at IS NULL AND expires_at > now()`,
      [this.tokens.hashToken(dto.token)],
    )) as { userId: string }[];

    if (!peek[0]) {
      await this.tokens.recordRejected(dto.token, 'password_reset', ip);
      throw new BadRequestException(GENERIC_TOKEN_ERROR);
    }

    const users = (await this.dataSource.query(
      `SELECT id, email, name, password_hash AS "passwordHash"
         FROM users WHERE id = $1`,
      [peek[0].userId],
    )) as Pick<UserRow, 'id' | 'email' | 'name' | 'passwordHash'>[];
    const user = users[0];

    if (!user) {
      await this.tokens.recordRejected(dto.token, 'password_reset', ip);
      throw new BadRequestException(GENERIC_TOKEN_ERROR);
    }

    const passwordError = validatePassword(dto.newPassword, {
      email: user.email,
      name: user.name,
    });

    if (passwordError) throw new BadRequestException(passwordError);

    if (await this.argon.verifyPassword(user.passwordHash, dto.newPassword)) {
      throw new BadRequestException(
        'A nova senha deve ser diferente da senha atual.',
      );
    }

    const passwordHash = await this.argon.hashPassword(dto.newPassword);

    const result = await this.dataSource.transaction(async (manager) => {
      const consumed = await this.tokens.consumeWithManager(
        manager,
        dto.token,
        'password_reset',
      );

      if (!consumed) return { outcome: 'invalid' as const };

      await manager.query(
        `UPDATE users
            SET password_hash = $1, token_version = token_version + 1, updated_at = now()
          WHERE id = $2`,
        [passwordHash, user.id],
      );
      await manager.query(
        `UPDATE refresh_tokens SET revoked_at = now()
          WHERE user_id = $1 AND revoked_at IS NULL`,
        [user.id],
      );
      await manager.query(
        `UPDATE auth_tokens SET used_at = now()
          WHERE user_id = $1 AND type = 'password_reset' AND used_at IS NULL AND id <> $2`,
        [user.id, consumed.id],
      );

      return { outcome: 'reset' as const };
    });

    if (result.outcome === 'invalid') {
      await this.tokens.recordRejected(dto.token, 'password_reset', ip);
      throw new BadRequestException(GENERIC_TOKEN_ERROR);
    }

    await this.events.record('token_consumed', user.id, ip);
    await this.events.record('password_reset_completed', user.id, ip);
    await this.enqueue('password-changed', { userId: user.id }, [
      'email-password-changed',
      user.id,
      randomUUID(),
    ]);

    return { message: 'Senha redefinida. Entre novamente.' };
  }

  async requestEmailChange(
    userId: string,
    dto: ChangeEmailDto,
  ): Promise<{ message: string }> {
    await this.rateLimiter.enforce([
      {
        scope: 'email-change-user-hour',
        identifier: userId,
        limit: 5,
        windowSeconds: 60 * 60,
      },
      accountSensitiveRule(userId),
    ]);

    const user = await this.dataSource
      .getRepository(User)
      .findOne({ where: { id: userId } });

    if (!user) throw new UnauthorizedException('Sessão inválida.');

    await this.authService.verifyAccountPassword(user, dto.password);

    const email = dto.email.trim().toLowerCase();

    if (email === user.email) {
      throw new BadRequestException('Este já é o seu e-mail.');
    }

    const existing = (await this.dataSource.query(
      `SELECT id FROM users WHERE lower(email) = $1 AND id <> $2 LIMIT 1`,
      [email, userId],
    )) as { id: string }[];

    if (existing[0]) {
      throw new ConflictException('Este e-mail já está cadastrado.');
    }

    try {
      await this.dataSource.transaction(async (manager) => {
        await manager.query(
          `UPDATE users SET pending_email = $1, updated_at = now() WHERE id = $2`,
          [email, userId],
        );
        await this.tokens.invalidateForUser(manager, userId, 'email_change');
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Este e-mail já está cadastrado.');
      }

      throw error;
    }

    await this.events.record('email_change_requested', userId);

    await this.enqueue('email-change-notify', { userId }, [
      'email-change-notify',
      userId,
      randomUUID(),
    ]);

    const authTokenId = randomUUID();

    await this.enqueue(
      'email-change-confirm',
      { userId, authTokenId },
      ['email-change-confirm', authTokenId],
    );

    return {
      message:
        'Enviamos um link de confirmação para o novo e-mail e um aviso para o endereço atual.',
    };
  }

  async cancelEmailChange(userId: string): Promise<{ message: string }> {
    await this.rateLimiter.enforce([accountSensitiveRule(userId)]);

    await this.dataSource.transaction(async (manager) => {
      await manager.query(
        `UPDATE users SET pending_email = NULL, updated_at = now() WHERE id = $1`,
        [userId],
      );
      await this.tokens.invalidateForUser(manager, userId, 'email_change');
    });

    await this.events.record('email_change_canceled', userId);

    return { message: 'Solicitação de troca de e-mail cancelada.' };
  }

  async confirmEmailChange(
    token: string,
    ip: string,
  ): Promise<{ changed: true }> {
    await this.rateLimiter.enforceTokenAttempts(ip, token);

    let result:
      | { outcome: 'invalid'; userId: string | null }
      | { outcome: 'changed'; userId: string; email: string };

    try {
      result = await this.dataSource.transaction(async (manager) => {
        const consumed = await this.tokens.consumeWithManager(
          manager,
          token,
          'email_change',
        );

        if (!consumed) return { outcome: 'invalid' as const, userId: null };

        const rows = (await manager.query(
          `SELECT id, pending_email AS "pendingEmail" FROM users WHERE id = $1 FOR UPDATE`,
          [consumed.userId],
        )) as { id: string; pendingEmail: string | null }[];
        const user = rows[0];

        if (
          !user ||
          !user.pendingEmail ||
          consumed.targetEmail !== user.pendingEmail
        ) {
          return { outcome: 'invalid' as const, userId: consumed.userId };
        }

        const pendingEmail = user.pendingEmail;

        await manager.query(
          `UPDATE users
              SET email = $1, pending_email = NULL, email_verified_at = now(),
                  token_version = token_version + 1, updated_at = now()
            WHERE id = $2`,
          [pendingEmail, user.id],
        );
        await manager.query(
          `UPDATE refresh_tokens SET revoked_at = now()
            WHERE user_id = $1 AND revoked_at IS NULL`,
          [user.id],
        );
        await manager.query(
          `UPDATE auth_tokens SET used_at = now()
            WHERE user_id = $1 AND type = 'email_change' AND used_at IS NULL AND id <> $2`,
          [user.id, consumed.id],
        );

        return {
          outcome: 'changed' as const,
          userId: user.id,
          email: pendingEmail,
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Este e-mail já está cadastrado.');
      }

      throw error;
    }

    if (result.outcome === 'invalid') {
      await this.tokens.recordRejected(token, 'email_change', ip);
      throw new BadRequestException(GENERIC_TOKEN_ERROR);
    }

    await this.events.record('token_consumed', result.userId, ip);
    await this.events.record('email_change_confirmed', result.userId, ip);
    await this.enqueue('email-changed', { userId: result.userId }, [
      'email-changed',
      result.userId,
      randomUUID(),
    ]);

    return { changed: true };
  }

  private async enqueue(
    name:
      | 'welcome'
      | 'resend-verification'
      | 'password-reset'
      | 'password-changed'
      | 'email-change-notify'
      | 'email-change-confirm'
      | 'email-changed',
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

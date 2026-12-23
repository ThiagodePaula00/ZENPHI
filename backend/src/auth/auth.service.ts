import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Repository } from 'typeorm';
import { randomUUID } from 'node:crypto';
import type { Request } from 'express';

import { logEvent, maskEmail } from '../common/logging.js';
import {
  clientIp,
  envInt,
  progressiveDelaySeconds,
  RateLimitService,
} from '../common/rate-limit.service.js';
import { requestIdOf } from '../common/request-context.js';
import { RefreshToken } from '../database/entities/refresh-token.entity.js';
import { User } from '../database/entities/user.entity.js';
import type { UserRole } from '../database/enums.js';
import { buildJobId } from '../email/email.jobs.js';
import { EmailQueue } from '../email/email.queue.js';
import { AuthChallengeService } from './challenge.service.js';
import { AuthEventsService } from './auth-events.service.js';
import { Argon2Service, validatePassword } from './password.js';
import { toPublicUser, type AuthPayload } from './public-user.js';
import { TokenService } from './token.service.js';
import {
  ChangePasswordDto,
  LoginDto,
  RegisterDto,
} from './dto/auth.dto.js';

export type { AuthPayload, PublicUser } from './public-user.js';

const INVALID_CREDENTIALS = 'E-mail ou senha inválidos.';
const PASSWORD_CHECK_FAILURE_SCOPE = 'sensitive-password-fail';

function authIpLimits(ip: string) {
  return {
    scope: 'auth-ip-15m',
    identifier: ip,
    limit: envInt(process.env, 'RL_AUTH_IP_LIMIT', 30),
    windowSeconds: envInt(process.env, 'RL_AUTH_IP_WINDOW_SECONDS', 900),
  };
}

function accountSensitiveLimits(userId: string) {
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

@Injectable()
export class AuthService implements OnModuleInit {
  private dummyHash = '';
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    @InjectRepository(RefreshToken)
    private readonly refreshTokens: Repository<RefreshToken>,
    private readonly argon: Argon2Service,
    private readonly tokens: TokenService,
    private readonly rateLimit: RateLimitService,
    private readonly challenges: AuthChallengeService,
    private readonly events: AuthEventsService,
    private readonly emailQueue: EmailQueue,
  ) {}

  async onModuleInit(): Promise<void> {
    this.dummyHash = await this.argon.hashPassword(
      `zenphi-dummy-${randomUUID()}`,
    );
  }

  async register(dto: RegisterDto, request: Request): Promise<AuthPayload> {
    const name = dto.name.trim();
    const email = dto.email.trim().toLowerCase();
    const ip = clientIp(request);

    // Layer limits run before Argon and any database work. Registrations
    // count attempts and successes, with a daily global cap.
    await this.rateLimit.enforce([
      authIpLimits(ip),
      {
        scope: 'register-ip-hour',
        identifier: ip,
        limit: envInt(process.env, 'RL_REGISTER_IP_LIMIT', 10),
        windowSeconds: envInt(
          process.env,
          'RL_REGISTER_IP_WINDOW_SECONDS',
          3600,
        ),
      },
      {
        scope: 'register-daily',
        identifier: 'global',
        limit: envInt(process.env, 'REGISTER_DAILY_CAP', 200),
        windowSeconds: 24 * 60 * 60,
      },
    ]);

    const failureCounts = await this.challenges.failures('register', {
      email,
      ip,
    });
    const failures = Math.max(failureCounts.account, failureCounts.ip);

    await this.applyProgressiveDelay(failures);
    await this.challenges.requireChallenge({
      action: 'register',
      challengeId: dto.challengeId,
      nonce: dto.nonce,
      ip,
      failures,
    });

    const passwordError = validatePassword(dto.password, { email, name });

    if (passwordError) {
      await this.challenges.recordFailure('register', { email, ip });
      throw new BadRequestException(passwordError);
    }

    const passwordHash = await this.argon.hashPassword(dto.password);

    let created: User;

    try {
      created = await this.dataSource.transaction(async (manager) => {
        // Serializes registrations to avoid two "first admins" at the same time.
        await manager.query(
          `SELECT pg_advisory_xact_lock(hashtext('zenphi:first-user-admin'))`,
        );

        const userRepo = manager.getRepository(User);
        const existing = await userRepo
          .createQueryBuilder('u')
          .where('lower(u.email) = :email', { email })
          .getOne();

        if (existing) {
          // Documented exception: 409 reveals whether an e-mail exists.
          // Mitigated by the register IP limits, daily cap and challenge.
          throw new ConflictException('Este e-mail já está cadastrado.');
        }

        const [{ count }] = (await manager.query(
          `SELECT count(*)::int AS count FROM "users"`,
        )) as { count: number }[];
        const firstAdmin = process.env.FIRST_USER_IS_ADMIN === 'true';
        const role: UserRole = firstAdmin && count === 0 ? 'admin' : 'user';

        const user = userRepo.create({
          name,
          email,
          passwordHash,
          role,
          tokenVersion: 0,
        });

        return userRepo.save(user);
      });
    } catch (error) {
      if (error instanceof ConflictException) {
        await this.challenges.recordFailure('register', { email, ip });
      }

      throw error;
    }

    await this.challenges.clearAccountFailures('register', email);
    await this.events.record('account_created', created.id, ip);
    await this.enqueueVerification(created.id);

    return this.issueSession(created);
  }

  async login(dto: LoginDto, request: Request): Promise<AuthPayload> {
    const email = dto.email.trim().toLowerCase();
    const ip = clientIp(request);

    // Hard IP limit before Argon; the account counter only delays/challenges.
    await this.rateLimit.enforce([authIpLimits(ip)]);

    const failureCounts = await this.challenges.failures('login', {
      email,
      ip,
    });
    const failures = Math.max(failureCounts.account, failureCounts.ip);

    await this.applyProgressiveDelay(failures);
    await this.challenges.requireChallenge({
      action: 'login',
      challengeId: dto.challengeId,
      nonce: dto.nonce,
      ip,
      failures,
    });

    const user = await this.users.findOne({ where: { email } });
    const hashToCheck = user?.passwordHash ?? this.dummyHash;
    const matches = await this.argon.verifyPassword(hashToCheck, dto.password);

    if (!user || !matches) {
      await this.challenges.recordFailure('login', { email, ip });
      await this.events.record('login_failed', user?.id ?? null, ip);
      logEvent('warn', 'login_failed', {
        email: maskEmail(email),
        ip,
        request_id: requestIdOf(request),
      });
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    await this.challenges.clearAccountFailures('login', email);
    await this.events.record('login_success', user.id, ip);

    return this.issueSession(user);
  }

  async refresh(refreshToken: string, ip: string): Promise<AuthPayload> {
    const tokenHash = this.tokens.hashRefreshToken(refreshToken);

    await this.rateLimit.enforce([
      {
        scope: 'refresh-ip-min',
        identifier: ip,
        limit: envInt(process.env, 'RL_REFRESH_IP_LIMIT', 60),
        windowSeconds: 60,
      },
      {
        scope: 'refresh-account-min',
        identifier: tokenHash,
        limit: envInt(process.env, 'RL_REFRESH_ACCOUNT_LIMIT', 60),
        windowSeconds: 60,
      },
    ]);

    const record = await this.refreshTokens.findOne({ where: { tokenHash } });

    if (!record) throw new UnauthorizedException('Sessão inválida. Entre novamente.');

    if (record.revokedAt) {
      await this.revokeFamily(record.familyId);
      await this.events.record('refresh_reuse_detected', record.userId, ip);
      throw new UnauthorizedException('Sessão inválida. Entre novamente.');
    }

    if (record.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException('Sessão expirada. Entre novamente.');
    }

    const result = await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(RefreshToken);
      const locked = await repo.findOne({
        where: { id: record.id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!locked) return null;

      if (locked.revokedAt) return { reused: true as const };

      const user = await manager
        .getRepository(User)
        .findOne({ where: { id: locked.userId } });

      if (!user) return null;

      const nextToken = this.tokens.generateRefreshToken();
      const created = await repo.save(
        repo.create({
          userId: user.id,
          familyId: locked.familyId,
          tokenHash: this.tokens.hashRefreshToken(nextToken),
          expiresAt: locked.expiresAt,
          revokedAt: null,
          replacedById: null,
        }),
      );

      await repo.update(
        { id: locked.id },
        { revokedAt: new Date(), replacedById: created.id },
      );

      const accessToken = await this.tokens.signAccessToken(user);
      const scheduled = await this.scheduledDeletionFor(user.id, manager);

      return {
        accessToken,
        refreshToken: nextToken,
        refreshExpiresAt: locked.expiresAt.toISOString(),
        user: toPublicUser(user, scheduled),
      };
    });

    if (!result) {
      throw new UnauthorizedException('Sessão inválida. Entre novamente.');
    }

    if ('reused' in result) {
      await this.revokeFamily(record.familyId);
      await this.events.record('refresh_reuse_detected', record.userId, ip);
      throw new UnauthorizedException('Sessão inválida. Entre novamente.');
    }

    return result;
  }

  async logout(refreshToken: string, ip: string): Promise<void> {
    const tokenHash = this.tokens.hashRefreshToken(refreshToken);

    await this.rateLimit.enforce([
      {
        scope: 'logout-ip-min',
        identifier: ip,
        limit: envInt(process.env, 'RL_LOGOUT_IP_LIMIT', 60),
        windowSeconds: 60,
      },
      {
        scope: 'logout-account-min',
        identifier: tokenHash,
        limit: envInt(process.env, 'RL_LOGOUT_ACCOUNT_LIMIT', 30),
        windowSeconds: 60,
      },
    ]);

    const record = await this.refreshTokens.findOne({ where: { tokenHash } });

    if (record) {
      await this.revokeFamily(record.familyId);
      await this.events.record('logout', record.userId, ip);
    }
  }

  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
  ): Promise<AuthPayload> {
    await this.rateLimit.enforce([accountSensitiveLimits(userId)]);

    const user = await this.users.findOne({ where: { id: userId } });

    if (!user) throw new UnauthorizedException('Sessão inválida.');

    await this.verifyAccountPassword(user, dto.currentPassword);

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
    const updated = await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(User);

      await repo.update({ id: userId }, { passwordHash });
      await repo.increment({ id: userId }, 'tokenVersion', 1);
      await manager
        .getRepository(RefreshToken)
        .update({ userId, revokedAt: IsNull() }, { revokedAt: new Date() });

      return repo.findOneOrFail({ where: { id: userId } });
    });

    await this.events.record('password_changed', userId);
    await this.enqueueEmailJob('password-changed', { userId }, [
      'email-password-changed',
      userId,
      randomUUID(),
    ]);

    return this.issueSession(updated);
  }

  async verifyAccountPassword(user: User, password: string): Promise<void> {
    const failures = await this.rateLimit.failureCount(
      PASSWORD_CHECK_FAILURE_SCOPE,
      user.id,
    );

    await this.applyProgressiveDelay(failures);

    const matches = await this.argon.verifyPassword(
      user.passwordHash,
      password,
    );

    if (!matches) {
      await this.rateLimit.recordFailure(
        PASSWORD_CHECK_FAILURE_SCOPE,
        user.id,
      );
      await this.events.record('password_check_failed', user.id);
      throw new BadRequestException('Senha atual incorreta.');
    }

    await this.rateLimit.clearFailures(PASSWORD_CHECK_FAILURE_SCOPE, user.id);
  }

  /** Invalidates all user sessions (password change or future deletion). */
  async revokeAllForUser(userId: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      await manager
        .getRepository(RefreshToken)
        .update({ userId, revokedAt: IsNull() }, { revokedAt: new Date() });
      await manager
        .getRepository(User)
        .increment({ id: userId }, 'tokenVersion', 1);
    });
  }

  async applyProgressiveDelay(failures: number): Promise<void> {
    const seconds = progressiveDelaySeconds(failures);

    if (seconds <= 0) return;

    await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
  }

  private async revokeFamily(familyId: string): Promise<void> {
    await this.refreshTokens.update(
      { familyId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }

  private async enqueueVerification(userId: string): Promise<void> {
    const authTokenId = randomUUID();
    const queued = await this.enqueueEmailJob(
      'verify-email',
      { userId, authTokenId },
      ['email-verify', authTokenId],
    );

    if (!queued) {
      this.logger.warn(`Verification e-mail not queued for user=${userId}`);
    }
  }

  private async enqueueEmailJob(
    name: 'verify-email' | 'password-changed',
    data: Record<string, string>,
    jobIdParts: string[],
  ): Promise<boolean> {
    try {
      await this.emailQueue.enqueue({
        name,
        data,
        jobId: buildJobId(...jobIdParts),
      });
      return true;
    } catch (error) {
      this.logger.error(
        `Could not queue ${name}: ${error instanceof Error ? error.name : 'error'}`,
      );
      return false;
    }
  }

  private async scheduledDeletionFor(
    userId: string,
    manager?: { query: (sql: string, params: unknown[]) => Promise<unknown> },
  ): Promise<Date | string | null> {
    const runner = manager ?? this.dataSource;
    const rows = (await runner.query(
      `SELECT scheduled_for AS "scheduledFor" FROM account_deletions
        WHERE user_id = $1 AND status = 'scheduled'
        ORDER BY scheduled_for DESC LIMIT 1`,
      [userId],
    )) as { scheduledFor: Date | string | null }[];

    return rows[0]?.scheduledFor ?? null;
  }

  private async issueSession(user: User): Promise<AuthPayload> {
    const refreshToken = this.tokens.generateRefreshToken();
    const expiresAt = this.tokens.refreshExpiry();

    await this.refreshTokens.insert({
      userId: user.id,
      familyId: randomUUID(),
      tokenHash: this.tokens.hashRefreshToken(refreshToken),
      expiresAt,
      revokedAt: null,
      replacedById: null,
    });

    const accessToken = await this.tokens.signAccessToken(user);
    const scheduled = await this.scheduledDeletionFor(user.id);

    return {
      accessToken,
      refreshToken,
      refreshExpiresAt: expiresAt.toISOString(),
      user: toPublicUser(user, scheduled),
    };
  }
}

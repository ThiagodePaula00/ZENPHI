import {
  BadRequestException,
  ConflictException,
  Injectable,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, QueryFailedError, Repository } from 'typeorm';
import { randomUUID } from 'node:crypto';

import { RefreshToken } from '../database/entities/refresh-token.entity.js';
import { User } from '../database/entities/user.entity.js';
import type { UserRole } from '../database/enums.js';
import { Argon2Service, validatePassword } from './password.js';
import { AuthRateLimiter, authRateLimitKey, clientIp } from './rate-limit.service.js';
import { TokenService } from './token.service.js';
import {
  ChangeEmailDto,
  ChangePasswordDto,
  DeleteAccountDto,
  LoginDto,
  RegisterDto,
} from './dto/auth.dto.js';
import type { Request } from 'express';

export type PublicUser = {
  id: string;
  email: string;
  name: string;
  role: UserRole;
};

export type AuthPayload = {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: string;
  user: PublicUser;
};

const INVALID_CREDENTIALS = 'E-mail ou senha inválidos.';

function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  };
}

@Injectable()
export class AuthService implements OnModuleInit {
  private dummyHash = '';

  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    @InjectRepository(RefreshToken)
    private readonly refreshTokens: Repository<RefreshToken>,
    private readonly argon: Argon2Service,
    private readonly tokens: TokenService,
    private readonly rateLimiter: AuthRateLimiter,
  ) {}

  async onModuleInit(): Promise<void> {
    this.dummyHash = await this.argon.hashPassword(
      `zenphi-dummy-${randomUUID()}`,
    );
  }

  async register(dto: RegisterDto, request: Request): Promise<AuthPayload> {
    const name = dto.name.trim();
    const email = dto.email.trim().toLowerCase();
    const keys = [authRateLimitKey('ip', clientIp(request))];

    this.rateLimiter.check(keys);

    const passwordError = validatePassword(dto.password, { email, name });

    if (passwordError) throw new BadRequestException(passwordError);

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
        this.rateLimiter.fail(keys);
      }

      throw error;
    }

    return this.issueSession(created);
  }

  async login(dto: LoginDto, request: Request): Promise<AuthPayload> {
    const email = dto.email.trim().toLowerCase();
    const keys = [
      authRateLimitKey('ip', clientIp(request)),
      authRateLimitKey('email', email),
    ];

    // The limit is checked before hashing to stop brute force early.
    this.rateLimiter.check(keys);

    const user = await this.users.findOne({ where: { email } });
    const hashToCheck = user?.passwordHash ?? this.dummyHash;
    const matches = await this.argon.verifyPassword(hashToCheck, dto.password);

    if (!user || !matches) {
      this.rateLimiter.fail(keys);
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    this.rateLimiter.reset(keys);

    return this.issueSession(user);
  }

  async refresh(refreshToken: string): Promise<AuthPayload> {
    const tokenHash = this.tokens.hashRefreshToken(refreshToken);
    const record = await this.refreshTokens.findOne({ where: { tokenHash } });

    if (!record) throw new UnauthorizedException('Sessão inválida. Entre novamente.');

    if (record.revokedAt) {
      await this.revokeFamily(record.familyId);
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

      return {
        accessToken,
        refreshToken: nextToken,
        refreshExpiresAt: locked.expiresAt.toISOString(),
        user: toPublicUser(user),
      };
    });

    if (!result) {
      throw new UnauthorizedException('Sessão inválida. Entre novamente.');
    }

    if ('reused' in result) {
      await this.revokeFamily(record.familyId);
      throw new UnauthorizedException('Sessão inválida. Entre novamente.');
    }

    return result;
  }

  async logout(refreshToken: string): Promise<void> {
    const tokenHash = this.tokens.hashRefreshToken(refreshToken);
    const record = await this.refreshTokens.findOne({ where: { tokenHash } });

    if (record) await this.revokeFamily(record.familyId);
  }

  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
  ): Promise<AuthPayload> {
    const keys = [authRateLimitKey('account', userId)];
    const user = await this.users.findOne({ where: { id: userId } });

    if (!user) throw new UnauthorizedException('Sessão inválida.');

    await this.verifyAccountPassword(user, dto.currentPassword, keys);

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

    return this.issueSession(updated);
  }

  async changeEmail(userId: string, dto: ChangeEmailDto): Promise<AuthPayload> {
    const keys = [authRateLimitKey('account', userId)];
    const user = await this.users.findOne({ where: { id: userId } });

    if (!user) throw new UnauthorizedException('Sessão inválida.');

    await this.verifyAccountPassword(user, dto.password, keys);

    const email = dto.email.trim().toLowerCase();

    if (email === user.email) {
      throw new BadRequestException('Este já é o seu e-mail.');
    }

    const existing = await this.users
      .createQueryBuilder('u')
      .where('lower(u.email) = :email', { email })
      .getOne();

    if (existing && existing.id !== userId) {
      throw new ConflictException('Este e-mail já está cadastrado.');
    }

    let updated: User;

    try {
      updated = await this.dataSource.transaction(async (manager) => {
        const repo = manager.getRepository(User);

        // Changing the e-mail ends every other session, like a password change.
        await repo.update({ id: userId }, { email });
        await repo.increment({ id: userId }, 'tokenVersion', 1);
        await manager
          .getRepository(RefreshToken)
          .update({ userId, revokedAt: IsNull() }, { revokedAt: new Date() });

        return repo.findOneOrFail({ where: { id: userId } });
      });
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string } | undefined)?.code === '23505'
      ) {
        throw new ConflictException('Este e-mail já está cadastrado.');
      }

      throw error;
    }

    return this.issueSession(updated);
  }

  async deleteAccount(userId: string, dto: DeleteAccountDto): Promise<void> {
    const keys = [authRateLimitKey('account', userId)];
    const user = await this.users.findOne({ where: { id: userId } });

    if (!user) throw new UnauthorizedException('Sessão inválida.');

    await this.verifyAccountPassword(user, dto.password, keys);

    // Database cascade removes sessions, cart and favorites.
    await this.users.delete({ id: userId });
  }

  private async verifyAccountPassword(
    user: User,
    password: string,
    keys: string[],
  ): Promise<void> {
    this.rateLimiter.check(keys);

    const matches = await this.argon.verifyPassword(user.passwordHash, password);

    if (!matches) {
      this.rateLimiter.fail(keys);
      throw new BadRequestException('Senha atual incorreta.');
    }

    this.rateLimiter.reset(keys);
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

  private async revokeFamily(familyId: string): Promise<void> {
    await this.refreshTokens.update(
      { familyId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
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

    return {
      accessToken,
      refreshToken,
      refreshExpiresAt: expiresAt.toISOString(),
      user: toPublicUser(user),
    };
  }
}

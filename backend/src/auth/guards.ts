import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { Request } from 'express';
import { DataSource } from 'typeorm';

import type { UserRole } from '../database/enums.js';
import { toPublicUser, type PublicUser } from './public-user.js';
import { TokenService } from './token.service.js';

export type AuthUser = PublicUser;

type AuthenticatedRequest = Request & { user?: AuthUser };

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthUser => {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    if (!request.user) throw new UnauthorizedException('Sessão inválida.');

    return request.user;
  },
);

type UserRow = {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  tokenVersion: number;
  emailVerifiedAt: Date | string | null;
  pendingEmail: string | null;
  deletionScheduledFor: Date | string | null;
};

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly tokens: TokenService,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = request.headers.authorization;

    if (!header?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Sessão inválida.');
    }

    const payload = await this.tokens.verifyAccessToken(header.slice(7).trim());

    if (!payload) {
      throw new UnauthorizedException('Sessão inválida.');
    }

    const rows = (await this.dataSource.query(
      `SELECT u.id, u.email, u.name, u.role, u.token_version AS "tokenVersion",
              u.email_verified_at AS "emailVerifiedAt", u.pending_email AS "pendingEmail",
              (SELECT d.scheduled_for FROM account_deletions d
                WHERE d.user_id = u.id AND d.status = 'scheduled'
                ORDER BY d.scheduled_for DESC LIMIT 1) AS "deletionScheduledFor"
         FROM users u WHERE u.id = $1`,
      [payload.sub],
    )) as UserRow[];
    const user = rows[0];

    if (!user || user.tokenVersion !== payload.ver || user.role !== payload.role) {
      throw new UnauthorizedException('Sessão inválida.');
    }

    request.user = toPublicUser(user, user.deletionScheduledFor);

    return true;
  }
}

@Injectable()
export class OriginGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();

    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return true;

    const frontendUrl = process.env.FRONTEND_URL;
    const origin = request.headers.origin;

    if (!frontendUrl || !origin || origin !== frontendUrl) {
      throw new ForbiddenException('Origem não permitida.');
    }

    return true;
  }
}

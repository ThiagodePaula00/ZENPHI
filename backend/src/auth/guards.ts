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
import { TokenService } from './token.service.js';

export type AuthUser = {
  id: string;
  email: string;
  name: string;
  role: 'user' | 'admin';
};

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
      `SELECT id, email, name, role, token_version AS "tokenVersion"
         FROM users WHERE id = $1`,
      [payload.sub],
    )) as UserRow[];
    const user = rows[0];

    if (!user || user.tokenVersion !== payload.ver || user.role !== payload.role) {
      throw new UnauthorizedException('Sessão inválida.');
    }

    request.user = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    };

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

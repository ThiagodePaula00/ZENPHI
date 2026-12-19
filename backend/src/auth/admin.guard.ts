import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';

import type { AuthUser } from './guards.js';

type AuthenticatedRequest = Request & { user?: AuthUser };

@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;

    // Must run after JwtAuthGuard, which loads the user from the database.
    if (!user) {
      throw new UnauthorizedException('Sessão inválida.');
    }

    if (user.role !== 'admin') {
      throw new ForbiddenException('Acesso restrito a administradores.');
    }

    return true;
  }
}

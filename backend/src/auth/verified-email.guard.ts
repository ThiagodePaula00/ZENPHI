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

/** Blocks costly or finalizing actions until the account e-mail is verified. */
@Injectable()
export class VerifiedEmailGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;

    // Must run after JwtAuthGuard, which loads the user from the database.
    if (!user) {
      throw new UnauthorizedException('Sessão inválida.');
    }

    if (!user.emailVerified) {
      throw new ForbiddenException('Confirme seu e-mail para continuar.');
    }

    return true;
  }
}

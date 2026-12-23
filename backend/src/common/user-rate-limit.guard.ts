import {
  CanActivate,
  ExecutionContext,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';

import type { AuthUser } from '../auth/guards.js';
import {
  clientIp,
  envInt,
  RateLimitService,
  type RateLimitRule,
} from './rate-limit.service.js';

export type UserRateLimitOptions = {
  scope: string;
  limitEnv: string;
  limit: number;
  windowEnv: string;
  windowSeconds: number;
  ip?: {
    scope: string;
    limitEnv: string;
    limit: number;
    windowEnv: string;
    windowSeconds: number;
  };
};

const USER_RATE_LIMIT_KEY = 'zenphi:user-rate-limit';

export const UserRateLimit = (options: UserRateLimitOptions) =>
  SetMetadata(USER_RATE_LIMIT_KEY, options);

type AuthenticatedRequest = Request & { user?: AuthUser };

/**
 * Per-user (and optional per-IP) Redis limit for authenticated routes.
 * Must run after JwtAuthGuard. Fails closed when Redis is unavailable.
 */
@Injectable()
export class UserRateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly rateLimit: RateLimitService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const options = this.reflector.getAllAndOverride<UserRateLimitOptions>(
      USER_RATE_LIMIT_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!options) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    if (!request.user) {
      throw new UnauthorizedException('Sessão inválida.');
    }

    const env = process.env;
    const rules: RateLimitRule[] = [
      {
        scope: options.scope,
        identifier: request.user.id,
        limit: envInt(env, options.limitEnv, options.limit),
        windowSeconds: envInt(env, options.windowEnv, options.windowSeconds),
      },
    ];

    if (options.ip) {
      rules.push({
        scope: options.ip.scope,
        identifier: clientIp(request),
        limit: envInt(env, options.ip.limitEnv, options.ip.limit),
        windowSeconds: envInt(
          env,
          options.ip.windowEnv,
          options.ip.windowSeconds,
        ),
      });
    }

    await this.rateLimit.enforce(rules);

    return true;
  }
}

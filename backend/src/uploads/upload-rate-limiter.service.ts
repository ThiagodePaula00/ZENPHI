import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';

import type { AuthUser } from '../auth/guards.js';
import {
  clientIp,
  envInt,
  RateLimitService,
} from '../common/rate-limit.service.js';
import {
  configInt,
  DEFAULT_UPLOAD_MAX_CONCURRENT,
} from './uploads.config.js';

type AuthenticatedRequest = Request & { user?: AuthUser };

/**
 * Concurrency semaphore around Sharp processing. It must be acquired before
 * decoding the image so parallel uploads cannot exhaust CPU/memory.
 */
@Injectable()
export class UploadRateLimiter {
  private readonly maxConcurrent: number;
  private active = 0;

  constructor(config: ConfigService) {
    this.maxConcurrent = configInt(
      config,
      'UPLOAD_MAX_CONCURRENT',
      DEFAULT_UPLOAD_MAX_CONCURRENT,
    );
  }

  acquire(): () => void {
    if (this.active >= this.maxConcurrent) {
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: 'Muitos uploads simultâneos. Tente novamente em instantes.',
          error: 'Too Many Requests',
          retryAfter: 5,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    this.active += 1;
    let released = false;

    return () => {
      if (released) return;
      released = true;
      this.active = Math.max(0, this.active - 1);
    };
  }
}

/**
 * Upload limits before the file is read: per user (20/min by default) and
 * per IP (30/min). Fails closed when Redis is unavailable.
 */
@Injectable()
export class UploadRateLimitGuard implements CanActivate {
  constructor(private readonly rateLimit: RateLimitService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    if (!request.user) {
      throw new UnauthorizedException('Sessão inválida.');
    }

    const env = process.env;

    await this.rateLimit.enforce([
      {
        scope: 'upload-user-min',
        identifier: request.user.id,
        limit: envInt(env, 'RL_UPLOAD_USER_LIMIT', 20),
        windowSeconds: envInt(env, 'RL_UPLOAD_USER_WINDOW_SECONDS', 60),
      },
      {
        scope: 'upload-ip-min',
        identifier: clientIp(request),
        limit: envInt(env, 'RL_UPLOAD_IP_LIMIT', 30),
        windowSeconds: envInt(env, 'RL_UPLOAD_IP_WINDOW_SECONDS', 60),
      },
    ]);

    return true;
  }
}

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
  configInt,
  DEFAULT_UPLOAD_MAX_CONCURRENT,
  DEFAULT_UPLOAD_RATE_LIMIT_PER_MINUTE,
} from './uploads.config.js';

type Entry = { count: number; resetAt: number };
type AuthenticatedRequest = Request & { user?: AuthUser };

@Injectable()
export class UploadRateLimiter {
  private readonly entries = new Map<string, Entry>();
  private readonly maxPerWindow: number;
  private readonly maxConcurrent: number;
  private active = 0;

  constructor(config: ConfigService) {
    this.maxPerWindow = configInt(
      config,
      'UPLOAD_RATE_LIMIT_PER_MINUTE',
      DEFAULT_UPLOAD_RATE_LIMIT_PER_MINUTE,
    );
    this.maxConcurrent = configInt(
      config,
      'UPLOAD_MAX_CONCURRENT',
      DEFAULT_UPLOAD_MAX_CONCURRENT,
    );
  }

  consume(userId: string): void {
    const now = Date.now();
    const entry = this.entries.get(userId);

    if (!entry || entry.resetAt <= now) {
      this.entries.set(userId, { count: 1, resetAt: now + 60_000 });
      return;
    }

    if (entry.count >= this.maxPerWindow) {
      const retryAfter = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      throw this.tooMany(
        'Muitos uploads em pouco tempo. Tente novamente mais tarde.',
        retryAfter,
      );
    }

    entry.count += 1;
  }

  // Limits concurrent image processing to protect CPU and memory.
  acquire(): () => void {
    if (this.active >= this.maxConcurrent) {
      throw this.tooMany(
        'Muitos uploads simultâneos. Tente novamente em instantes.',
        5,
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

  private tooMany(message: string, retryAfter: number): HttpException {
    return new HttpException(
      {
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        message,
        error: 'Too Many Requests',
        retryAfter,
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}

@Injectable()
export class UploadRateLimitGuard implements CanActivate {
  constructor(private readonly limiter: UploadRateLimiter) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    if (!request.user) {
      throw new UnauthorizedException('Sessão inválida.');
    }

    this.limiter.consume(request.user.id);
    return true;
  }
}

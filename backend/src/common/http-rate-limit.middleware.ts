import { HttpException } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

import { sendHttpException } from './http-errors.js';
import {
  clientIp,
  envInt,
  RateLimitService,
  type RateLimitRule,
  type UnavailablePolicy,
} from './rate-limit.service.js';

const HEALTH_PATHS = new Set(['/health/live', '/health/ready']);
const PUBLIC_READ_PREFIXES = ['/products', '/home', '/categories', '/uploads'];
const WEBHOOK_PREFIX = '/payments/webhook/';

export function isWebhook(method: string, path: string): boolean {
  return method === 'POST' && path.startsWith(WEBHOOK_PREFIX);
}

export function isPublicRead(method: string, path: string): boolean {
  if (method !== 'GET' && method !== 'HEAD') return false;

  return PUBLIC_READ_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}

export function isPublicView(method: string, path: string): boolean {
  return method === 'POST' && /^\/products\/[^/]+\/view$/.test(path);
}

/**
 * Sensitive routes (including authenticated GETs such as /cart, /favorites,
 * /auth/me and /admin/*) fail closed when Redis is unavailable. Only public
 * reads, CORS preflight and the public view-tracking write use the local
 * emergency limiter instead (documented exception).
 */
export function rateLimitUnavailablePolicy(
  method: string,
  path: string,
): UnavailablePolicy {
  if (method === 'OPTIONS' || isPublicRead(method, path)) return 'local';

  if (isPublicView(method, path)) return 'local';

  // Payment webhooks are authenticated by signature and idempotent in the
  // database, so they keep working with the local limiter if Redis is down.
  if (isWebhook(method, path)) return 'local';

  return 'closed';
}

export function createHttpRateLimitMiddleware(rateLimit: RateLimitService) {
  return async (
    request: Request,
    response: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      if (HEALTH_PATHS.has(request.path)) {
        next();
        return;
      }

      const ip = clientIp(request);
      const env = process.env;
      const publicRead = isPublicRead(request.method, request.path);
      const webhook = isWebhook(request.method, request.path);
      const policy = rateLimitUnavailablePolicy(request.method, request.path);

      const globalLimit = envInt(env, 'RL_GLOBAL_LIMIT', 3000);
      const globalRule: RateLimitRule = {
        scope: 'global-10s',
        identifier: 'instance',
        limit: globalLimit,
        windowSeconds: envInt(env, 'RL_GLOBAL_WINDOW_SECONDS', 10),
        localLimit: Math.min(globalLimit, 300),
      };

      // Emergency ceiling. Public traffic keeps working with a local counter
      // while Redis is down; sensitive routes fail closed below.
      await rateLimit.enforce([globalRule], { unavailable: 'local' });

      const rules: RateLimitRule[] = [
        webhook
          ? {
              scope: 'webhook-ip-min',
              identifier: ip,
              limit: envInt(env, 'RL_WEBHOOK_IP_LIMIT', 600),
              windowSeconds: 60,
            }
          : {
              scope: 'ip-min',
              identifier: ip,
              limit: envInt(env, 'RL_IP_LIMIT', 120),
              windowSeconds: envInt(env, 'RL_IP_WINDOW_SECONDS', 60),
            },
        {
          scope: 'ip-burst',
          identifier: ip,
          limit: envInt(env, 'RL_IP_BURST_LIMIT', 30),
          windowSeconds: envInt(env, 'RL_IP_BURST_WINDOW_SECONDS', 10),
        },
      ];

      if (publicRead) {
        rules.push({
          scope: 'public-read-min',
          identifier: ip,
          limit: envInt(env, 'RL_PUBLIC_READ_LIMIT', 300),
          windowSeconds: envInt(env, 'RL_PUBLIC_READ_WINDOW_SECONDS', 60),
        });
      }

      await rateLimit.enforce(rules, { unavailable: policy });
      next();
    } catch (error) {
      if (error instanceof HttpException) {
        sendHttpException(response, error);
        return;
      }

      next(error);
    }
  };
}

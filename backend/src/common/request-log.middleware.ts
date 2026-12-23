import type { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';

import { logEvent } from './logging.js';
import { clientIp } from './rate-limit.service.js';
import type { RequestWithContext } from './request-context.js';

const HEALTH_PATHS = new Set(['/health/live', '/health/ready']);

/**
 * Adds `X-Request-Id` and writes one JSON access log per request.
 * The raw query string, headers and body are never logged.
 */
export function createRequestLogMiddleware() {
  return (request: Request, response: Response, next: NextFunction): void => {
    const requestId = randomUUID();
    (request as RequestWithContext).requestId = requestId;
    response.setHeader('X-Request-Id', requestId);

    const started = process.hrtime.bigint();
    const path = request.path || '/';

    response.on('finish', () => {
      if (HEALTH_PATHS.has(path)) return;

      const durationMs =
        Number(process.hrtime.bigint() - started) / 1_000_000;
      const status = response.statusCode;
      const level = status >= 500 ? 'error' : status === 429 ? 'warn' : 'info';
      const user = (request as RequestWithContext).user;

      logEvent(
        level,
        status >= 500
          ? 'http_error'
          : status === 429
            ? 'http_rate_limited'
            : 'http_request',
        {
          request_id: requestId,
          method: request.method,
          path,
          status,
          duration_ms: Math.round(durationMs * 10) / 10,
          ip: clientIp(request),
          user_id: user?.id ?? null,
        },
      );
    });

    next();
  };
}

import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { json, type NextFunction, type Request, type Response } from 'express';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';

import { AppModule } from './app.module.js';
import { AllExceptionsFilter } from './common/all-exceptions.filter.js';
import { uploadMaxBytes } from './uploads/uploads.config.js';
import { parseBodyLimit } from './common/body-limit.js';
import { createHttpRateLimitMiddleware } from './common/http-rate-limit.middleware.js';
import { createRequestLogMiddleware } from './common/request-log.middleware.js';
import { envInt, RateLimitService } from './common/rate-limit.service.js';
import { validateRuntimeConfig } from './config/runtime-config.js';

async function bootstrap() {
  validateRuntimeConfig();

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  });

  // Lets BullMQ workers close their Redis connections on shutdown.
  app.enableShutdownHooks();
  app.disable('x-powered-by');

  const hops = Number(process.env.TRUST_PROXY_HOPS ?? 0);

  if (Number.isInteger(hops) && hops > 0) {
    app.set('trust proxy', hops);
  }

  const bodyLimit = parseBodyLimit(process.env.REQUEST_BODY_LIMIT);

  app.use((_request: Request, response: Response, next: NextFunction) => {
    // Personalised API responses are never cached unless a route opts in
    // (public uploads set their own immutable Cache-Control).
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Vary', 'Origin');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=()',
    );

    if (process.env.NODE_ENV === 'production') {
      response.setHeader(
        'Strict-Transport-Security',
        'max-age=31536000; includeSubDomains',
      );
    }

    next();
  });

  app.use(createRequestLogMiddleware());

  // Reject malformed or oversized declared bodies before reading them.
  app.use((request: Request, response: Response, next: NextFunction) => {
    const header = request.headers['content-length'];

    if (header !== undefined) {
      const raw = Array.isArray(header) ? header[0] : header;

      const mediaUpload = request.is('multipart/form-data') &&
        (request.path === '/admin/uploads' ||
          request.path.startsWith('/product-reviews/') ||
          request.path === '/profile-photo' ||
          /^\/orders\/[^/]+\/returns$/i.test(request.path));
      const limit = mediaUpload ? uploadMaxBytes() * 4 + 64 * 1024 : bodyLimit.bytes;
      if (!/^\d+$/.test(raw.trim()) || Number(raw) > limit) {
        response.status(413).json({
          statusCode: 413,
          message: 'Requisição muito grande.',
          error: 'Payload Too Large',
        });
        return;
      }
    }

    next();
  });

  app.use(
    json({
      limit: bodyLimit.bytes,
      // Payment webhooks need the exact raw bytes to verify the provider
      // signature. Only those paths keep a copy.
      verify: (
        request: IncomingMessage,
        _response: ServerResponse,
        buffer: Buffer,
      ) => {
        const url =
          (request as IncomingMessage & { originalUrl?: string }).originalUrl ??
          '';

        if (url.startsWith('/payments/webhook/')) {
          (request as IncomingMessage & { rawBody?: Buffer }).rawBody =
            Buffer.from(buffer);
        }
      },
    }),
  );
  app.useBodyParser('urlencoded', {
    extended: true,
    limit: bodyLimit.bytes,
  });

  // Converts parser errors (oversized chunked body, invalid JSON) to JSON.
  app.use(
    (
      error: unknown,
      _request: Request,
      response: Response,
      next: NextFunction,
    ) => {
      const status =
        typeof error === 'object' && error !== null
          ? Number((error as { status?: unknown }).status)
          : 0;

      if (status === 413) {
        response.status(413).json({
          statusCode: 413,
          message: 'Requisição muito grande.',
          error: 'Payload Too Large',
        });
        return;
      }

      if (status === 400) {
        response.status(400).json({
          statusCode: 400,
          message: 'Requisição inválida.',
          error: 'Bad Request',
        });
        return;
      }

      next(error);
    },
  );

  const whitelist = (process.env.CORS_WHITELIST ?? '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  app.enableCors({
    origin: whitelist.length > 0 ? whitelist : false,
    // Auth uses Bearer tokens; the refresh cookie belongs to the Next origin.
    credentials: false,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 600,
  });

  const rateLimit = app.get(RateLimitService);

  app.use(createHttpRateLimitMiddleware(rateLimit));

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());

  const port = Number(process.env.PORT ?? 3000);

  await app.listen(port);

  const server = app.getHttpServer() as Server;

  server.requestTimeout = envInt(process.env, 'REQUEST_TIMEOUT_MS', 30_000);
  server.headersTimeout = envInt(process.env, 'HEADERS_TIMEOUT_MS', 10_000);
  server.keepAliveTimeout = envInt(
    process.env,
    'KEEP_ALIVE_TIMEOUT_MS',
    5_000,
  );
}
await bootstrap();

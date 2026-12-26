import { createBullBoard } from '@bull-board/api';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { ExpressAdapter } from '@bull-board/express';
import { Queue } from 'bullmq';
import { timingSafeEqual } from 'node:crypto';
import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';

import { bullConnection } from './config/redis.js';
import {
  EMAIL_QUEUE,
  QUEUE_PREFIX,
  RETURNS_QUEUE,
  UPLOADS_QUEUE,
} from './queue/queue.constants.js';

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left, 'utf8');
  const b = Buffer.from(right, 'utf8');

  if (a.length !== b.length) return false;

  return timingSafeEqual(a, b);
}

type AuthMiddleware = (
  request: Request,
  response: Response,
  next: NextFunction,
) => void;

function basicAuth(): AuthMiddleware | null {
  const user = process.env.BULL_BOARD_USER?.trim() ?? '';
  const password = process.env.BULL_BOARD_PASSWORD ?? '';
  const production = process.env.NODE_ENV === 'production';
  const allowUnauthenticated =
    process.env.BULL_BOARD_ALLOW_UNAUTHENTICATED === 'true';

  if ((user && !password) || (!user && password)) {
    throw new Error(
      'Defina BULL_BOARD_USER e BULL_BOARD_PASSWORD juntos, ou nenhum dos dois.',
    );
  }

  if (!user || !password) {
    if (production) {
      throw new Error(
        'BULL_BOARD_USER e BULL_BOARD_PASSWORD são obrigatórios em produção.',
      );
    }

    if (allowUnauthenticated) return null;

    throw new Error(
      'Defina BULL_BOARD_USER e BULL_BOARD_PASSWORD; BULL_BOARD_ALLOW_UNAUTHENTICATED=true só é permitido no desenvolvimento local.',
    );
  }

  return (request, response, next) => {
    const header = request.headers.authorization;

    if (header?.startsWith('Basic ')) {
      const decoded = Buffer.from(header.slice(6), 'base64').toString('utf8');
      const separator = decoded.indexOf(':');

      if (separator >= 0) {
        const givenUser = decoded.slice(0, separator);
        const givenPassword = decoded.slice(separator + 1);

        if (safeEqual(givenUser, user) && safeEqual(givenPassword, password)) {
          next();
          return;
        }
      }
    }

    response.setHeader('WWW-Authenticate', 'Basic realm="ZENPHI Bull Board"');
    response.status(401).json({
      statusCode: 401,
      message: 'Autenticação necessária.',
    });
  };
}

async function bootstrap() {
  const connection = bullConnection();
  const queues = [
    new Queue(EMAIL_QUEUE, { connection, prefix: QUEUE_PREFIX }),
    new Queue(UPLOADS_QUEUE, { connection, prefix: QUEUE_PREFIX }),
    new Queue(RETURNS_QUEUE, { connection, prefix: QUEUE_PREFIX }),
  ];

  const serverAdapter = new ExpressAdapter();
  serverAdapter.setBasePath('/');
  createBullBoard({
    queues: queues.map((queue) => new BullMQAdapter(queue)),
    serverAdapter,
  });

  const app = express();
  app.disable('x-powered-by');
  app.use((_request, response, next) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  app.get('/health', (_request, response) => {
    response.status(200).json({ status: 'ok' });
  });

  const auth = basicAuth();
  if (auth) app.use(auth);

  app.use(serverAdapter.getRouter());

  const port = Number(process.env.BULL_BOARD_PORT ?? 3004);
  const host = process.env.BULL_BOARD_HOST?.trim() || '127.0.0.1';

  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error('BULL_BOARD_PORT inválido.');
  }

  const server = app.listen(port, host, () => {
    console.log(`Bull Board listening on http://${host}:${port}`);
  });

  const shutdown = () => {
    server.close(() => {
      void Promise.allSettled(queues.map((queue) => queue.close())).then(() =>
        process.exit(0),
      );
    });
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

await bootstrap();

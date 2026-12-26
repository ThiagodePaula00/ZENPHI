import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import { validateRuntimeConfig } from './config/runtime-config.js';
import { WorkerModule } from './queue/worker.module.js';

async function bootstrap() {
  validateRuntimeConfig();

  const app = await NestFactory.createApplicationContext(WorkerModule);
  // Closes BullMQ worker and Redis connections on SIGTERM/SIGINT.
  app.enableShutdownHooks();

  Logger.log(
    'Worker started: consuming e-mail, upload and return jobs.',
    'Worker',
  );
}

await bootstrap();

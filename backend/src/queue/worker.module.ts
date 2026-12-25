import { Module } from '@nestjs/common';

import { AppModule } from '../app.module.js';
import { JobsModule } from './jobs.module.js';

/**
 * Worker entrypoint module. Reuses the API modules (database, e-mail,
 * storage) and registers the BullMQ consumers only in this process.
 */
@Module({
  imports: [AppModule, JobsModule],
})
export class WorkerModule {}

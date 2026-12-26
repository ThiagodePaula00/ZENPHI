import { Logger } from '@nestjs/common';

import { buildJobId } from '../email/email.jobs.js';
import type { EmailQueue } from '../email/email.queue.js';

const logger = new Logger('ReturnEmail');

/**
 * Queues the return decision e-mail. Best effort: a queue failure must not
 * break the approval or rejection flow.
 */
export async function enqueueReturnEmail(
  queue: EmailQueue,
  name: 'return-approved' | 'return-rejected',
  returnId: string,
): Promise<void> {
  try {
    await queue.enqueue({
      name,
      data: { returnId },
      jobId: buildJobId(name, returnId),
    });
  } catch (error) {
    logger.warn(
      `Could not queue ${name}: ${error instanceof Error ? error.name : 'error'}`,
    );
  }
}

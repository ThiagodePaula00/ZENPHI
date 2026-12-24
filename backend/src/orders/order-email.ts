import { Logger } from '@nestjs/common';

import { buildJobId } from '../email/email.jobs.js';
import type { EmailQueue } from '../email/email.queue.js';

const logger = new Logger('OrderEmail');

/**
 * Queues an order e-mail. Best effort: a queue failure must not break the
 * payment or delivery flow.
 */
export async function enqueueOrderEmail(
  queue: EmailQueue,
  name: 'order-paid' | 'order-delivered',
  orderId: string,
): Promise<void> {
  try {
    await queue.enqueue({
      name,
      data: { orderId },
      jobId: buildJobId(name, orderId),
    });
  } catch (error) {
    logger.warn(
      `Could not queue ${name}: ${error instanceof Error ? error.name : 'error'}`,
    );
  }
}

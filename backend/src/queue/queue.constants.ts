/** BullMQ queue names. Server-side constants only, never user input. */
export const EMAIL_QUEUE = 'emails';

/** Prefix for every BullMQ key in Redis. */
export const QUEUE_PREFIX = 'zenphi';

/** Default retry policy for e-mail jobs (see BullMQ backoff). */
export const EMAIL_JOB_OPTIONS = {
  attempts: 5,
  backoff: { type: 'exponential' as const, delay: 30_000 },
  removeOnComplete: { age: 24 * 3600, count: 1000 },
  removeOnFail: { age: 7 * 24 * 3600 },
};

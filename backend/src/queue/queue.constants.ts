/** BullMQ queue names. Server-side constants only, never user input. */
export const EMAIL_QUEUE = 'emails';
export const UPLOADS_QUEUE = 'uploads';

/** Prefix for every BullMQ key in Redis. */
export const QUEUE_PREFIX = 'zenphi';

/** Delayed job that executes a scheduled account deletion. */
export const ACCOUNT_DELETE_JOB = 'account-delete';

export const ACCOUNT_DELETE_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: 'exponential' as const, delay: 30_000 },
  removeOnComplete: true,
  removeOnFail: { age: 7 * 24 * 3600 },
};

/** Default retry policy for e-mail jobs (see BullMQ backoff). */
export const EMAIL_JOB_OPTIONS = {
  attempts: 5,
  backoff: { type: 'exponential' as const, delay: 30_000 },
  removeOnComplete: { age: 24 * 3600, count: 1000 },
  removeOnFail: { age: 7 * 24 * 3600 },
};

/** Image job consumed by the worker (Sharp runs only there). */
export const UPLOAD_JOB = 'process-image';

/** Prefix for validation errors that must not be retried by the worker. */
export const INVALID_IMAGE_PREFIX = 'invalid-image:';

export const UPLOAD_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: 'exponential' as const, delay: 5_000 },
  removeOnComplete: { age: 3600, count: 100 },
  removeOnFail: { age: 7 * 24 * 3600 },
};

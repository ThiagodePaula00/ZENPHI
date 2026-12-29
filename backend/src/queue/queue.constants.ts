/** BullMQ queue names. Server-side constants only, never user input. */
export const EMAIL_QUEUE = 'emails';
export const UPLOADS_QUEUE = 'uploads';
export const RETURNS_QUEUE = 'returns';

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

/** Delayed job that expires a withdrawal return past its postage deadline. */
export const RETURN_EXPIRE_JOB = 'return-expire';

/** Refund job processed after the admin approves the return inspection. */
export const RETURN_REFUND_JOB = 'return-refund';

/** Persistent outbox job for late-payment refunds. */
export const PAYMENT_REFUND_JOB = 'payment-refund';

export const PAYMENT_REFUND_JOB_OPTIONS = {
  attempts: 5,
  backoff: { type: 'exponential' as const, delay: 30_000 },
  removeOnComplete: { age: 24 * 3600, count: 500 },
  removeOnFail: { age: 7 * 24 * 3600, count: 500 },
};

export const RETURN_EXPIRE_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: 'exponential' as const, delay: 30_000 },
  removeOnComplete: true,
  removeOnFail: { age: 7 * 24 * 3600, count: 500 },
};

export const RETURN_REFUND_JOB_OPTIONS = {
  attempts: 5,
  backoff: { type: 'exponential' as const, delay: 30_000 },
  removeOnComplete: { age: 24 * 3600, count: 500 },
  removeOnFail: { age: 7 * 24 * 3600, count: 500 },
};

/**
 * Image jobs carry only a random temp filename, never the image bytes.
 * Completed metadata is kept briefly so a timed-out request can remove a late
 * saved file; failed jobs are also kept briefly for debugging.
 */
export const UPLOAD_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: 'exponential' as const, delay: 5_000 },
  removeOnComplete: { age: 60, count: 20 },
  removeOnFail: { age: 5 * 60, count: 20 },
};

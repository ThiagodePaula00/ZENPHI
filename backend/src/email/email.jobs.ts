/**
 * Server-side allowlist of e-mail jobs. Job names and templates are constants;
 * payloads carry internal IDs only (never tokens, e-mails or links).
 */
export const EMAIL_JOB_NAMES = [
  'email-test',
  'verify-email',
  'resend-verification',
  'welcome',
  'email-change-confirm',
  'email-change-notify',
  'email-changed',
  'password-reset',
  'password-changed',
  'account-delete-confirm',
  'account-deletion-scheduled',
  'account-deletion-canceled',
  'account-deleted',
  'account-deletion-blocked',
  'order-paid',
  'order-delivered',
  'return-approved',
  'return-rejected',
  'newsletter-product',
  'newsletter-coupon',
  'newsletter-back-in-stock',
] as const;

export type EmailJobName = (typeof EMAIL_JOB_NAMES)[number];

export const EMAIL_JOB_PAYLOAD_KEYS: Record<EmailJobName, readonly string[]> = {
  'email-test': ['requestId'],
  'verify-email': ['userId', 'authTokenId'],
  'resend-verification': ['userId', 'authTokenId'],
  welcome: ['userId'],
  'email-change-confirm': ['userId', 'authTokenId'],
  'email-change-notify': ['userId'],
  'email-changed': ['userId'],
  'password-reset': ['userId', 'authTokenId'],
  'password-changed': ['userId'],
  'account-delete-confirm': ['userId', 'authTokenId'],
  'account-deletion-scheduled': ['userId', 'authTokenId', 'deletionId'],
  'account-deletion-canceled': ['userId'],
  'account-deleted': ['userId'],
  'account-deletion-blocked': ['userId'],
  'order-paid': ['orderId'],
  'order-delivered': ['orderId'],
  'return-approved': ['returnId'],
  'return-rejected': ['returnId'],
  'newsletter-product': ['productId', 'subscriberId'],
  'newsletter-coupon': ['couponId', 'subscriberId'],
  'newsletter-back-in-stock': ['alertId'],
};

export function isEmailJobName(value: string): value is EmailJobName {
  return (EMAIL_JOB_NAMES as readonly string[]).includes(value);
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

/**
 * Validates a job payload: plain object, only the keys allowed for the job,
 * UUIDs where required, no arrays or nested objects.
 */
export function validateEmailJobPayload(
  name: EmailJobName,
  data: unknown,
): Record<string, string> | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;

  const record = data as Record<string, unknown>;
  const allowed = EMAIL_JOB_PAYLOAD_KEYS[name];
  const keys = Object.keys(record);

  if (keys.length === 0 || keys.some((key) => !allowed.includes(key))) {
    return null;
  }

  const clean: Record<string, string> = {};

  for (const key of keys) {
    const value = record[key];

    if (typeof value !== 'string') return null;

    if (key === 'requestId') {
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(value)) return null;
    } else if (!isUuid(value)) {
      return null;
    }

    clean[key] = value;
  }

  return clean;
}

/**
 * Builds a deterministic job id from server-side IDs and timestamps.
 * Rejects `:` (BullMQ key separator) and ids that are only digits.
 */
export function buildJobId(...parts: string[]): string {
  const id = parts.join('-');

  if (
    id.length === 0 ||
    id.length > 128 ||
    id.includes(':') ||
    /^\d+$/.test(id) ||
    !/^[A-Za-z0-9_-]+$/.test(id)
  ) {
    throw new Error('Invalid job id.');
  }

  return id;
}

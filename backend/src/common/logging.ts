export type LogLevel = 'info' | 'warn' | 'error';

/** Masks the local part of an e-mail; full addresses never reach the logs. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');

  if (at <= 0) return '***';

  return `${email.slice(0, 1)}***@${email.slice(at + 1)}`;
}

/** Removes credentials, bearer tokens and e-mail addresses from log text. */
export function redactLogText(text: string): string {
  return text
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, (match) =>
      maskEmail(match),
    )
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]')
    .replace(
      /("?(?:password|senha|token|refreshToken|accessToken|authorization|cookie|secret)"?\s*[:=]\s*"?)[^"',\s}]+/gi,
      '$1[redacted]',
    );
}

/** Writes one JSON log line. Never pass secrets or raw payloads here. */
export function logEvent(
  level: LogLevel,
  event: string,
  fields: Record<string, unknown> = {},
): void {
  const line = redactLogText(
    JSON.stringify({
      time: new Date().toISOString(),
      level,
      event,
      ...fields,
    }),
  );

  if (level === 'error') {
    process.stderr.write(`${line}\n`);
  } else {
    process.stdout.write(`${line}\n`);
  }
}

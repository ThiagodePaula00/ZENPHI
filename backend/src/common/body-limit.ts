export type BodyLimit = { label: string; bytes: number };

/**
 * Parses REQUEST_BODY_LIMIT (for example `100kb`, `256kb`, `1mb`).
 * An invalid value fails closed instead of silently using an open limit.
 */
export function parseBodyLimit(raw: string | undefined): BodyLimit {
  const label = (raw ?? '100kb').trim().toLowerCase();
  const match = /^(\d+)\s*(b|kb|mb)?$/.exec(label);

  if (!match) {
    throw new Error(
      'Variável de ambiente REQUEST_BODY_LIMIT inválida. Use um valor como 100kb.',
    );
  }

  const amount = Number(match[1]);
  const unit = match[2] ?? 'b';
  const multiplier = unit === 'mb' ? 1024 * 1024 : unit === 'kb' ? 1024 : 1;
  const bytes = amount * multiplier;

  if (!Number.isSafeInteger(bytes) || bytes <= 0) {
    throw new Error(
      'Variável de ambiente REQUEST_BODY_LIMIT inválida. Use um valor como 100kb.',
    );
  }

  return { label, bytes };
}

/**
 * Worker options read when the worker process starts. The API process does
 * not import this file, so invalid worker settings fail only the worker.
 */
function positiveInt(name: string, fallback: number): number {
  const raw = process.env[name];

  if (raw === undefined || raw.trim() === '') return fallback;

  const value = Number(raw);

  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(
      `Configuração inválida: ${name} deve ser um inteiro positivo.`,
    );
  }

  return value;
}

/** E-mail jobs run with a small concurrency and an explicit per-second cap. */
export const EMAIL_WORKER_OPTIONS = {
  concurrency: positiveInt('EMAIL_WORKER_CONCURRENCY', 3),
  limiter: {
    max: positiveInt('EMAIL_WORKER_MAX_PER_SECOND', 2),
    duration: 1000,
  },
};

/** Sharp is CPU-heavy, so image jobs run with low parallelism in the worker. */
export const UPLOAD_WORKER_OPTIONS = {
  concurrency: positiveInt('UPLOAD_WORKER_CONCURRENCY', 2),
};

/** Return expiry and refund jobs make external calls; keep concurrency low. */
export const RETURN_WORKER_OPTIONS = {
  concurrency: positiveInt('RETURN_WORKER_CONCURRENCY', 2),
};

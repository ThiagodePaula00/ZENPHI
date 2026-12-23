import { HttpException, HttpStatus } from '@nestjs/common';
import type { Response } from 'express';

type ErrorBody = {
  message?: string | string[];
  error?: string;
  retryAfter?: number;
  [key: string]: unknown;
};

/** Writes a Nest HttpException response from Express middleware. */
export function sendHttpException(
  response: Response,
  exception: HttpException,
): void {
  const status = exception.getStatus();
  const body = exception.getResponse();

  response.setHeader('Cache-Control', 'no-store');

  if (typeof body === 'string') {
    response.status(status).json({
      statusCode: status,
      message: body,
      error: HttpStatus[status] ?? 'Error',
    });
    return;
  }

  const payload = body as ErrorBody;

  if (
    status === HttpStatus.TOO_MANY_REQUESTS &&
    typeof payload.retryAfter === 'number'
  ) {
    response.setHeader('Retry-After', String(payload.retryAfter));
  }

  const extra: Record<string, unknown> = {};

  for (const key of Object.keys(payload)) {
    if (
      key !== 'statusCode' &&
      key !== 'message' &&
      key !== 'error' &&
      key !== 'retryAfter'
    ) {
      extra[key] = payload[key];
    }
  }

  response.status(status).json({
    statusCode: status,
    message: payload.message ?? 'Erro na requisição',
    error: payload.error ?? (HttpStatus[status] ?? 'Error'),
    ...extra,
  });
}

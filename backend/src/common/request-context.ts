import type { Request } from 'express';

export type RequestWithContext = Request & {
  requestId?: string;
  user?: { id?: string; role?: string };
};

export function requestIdOf(request: Request): string | undefined {
  return (request as RequestWithContext).requestId;
}

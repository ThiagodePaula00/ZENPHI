import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { describe, expect, it } from 'vitest';

import { AdminGuard } from './admin.guard.js';

function contextWithUser(user?: { id: string; role: 'user' | 'admin' }): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as unknown as ExecutionContext;
}

describe('AdminGuard', () => {
  const guard = new AdminGuard();

  it('recusa sessão sem usuário com 401', () => {
    expect(() => guard.canActivate(contextWithUser())).toThrow(
      UnauthorizedException,
    );
  });

  it('recusa usuário comum com 403', () => {
    try {
      guard.canActivate(
        contextWithUser({ id: 'user-1', role: 'user' }),
      );
      expect.unreachable('deveria lançar 403');
    } catch (error) {
      expect(error).toBeInstanceOf(ForbiddenException);
      expect((error as ForbiddenException).getStatus()).toBe(403);
      expect((error as ForbiddenException).message).toBe(
        'Acesso restrito a administradores.',
      );
    }
  });

  it('libera administrador', () => {
    expect(
      guard.canActivate(contextWithUser({ id: 'admin-1', role: 'admin' })),
    ).toBe(true);
  });
});

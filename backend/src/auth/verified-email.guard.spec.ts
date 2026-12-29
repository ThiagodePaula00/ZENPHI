import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { describe, expect, it } from 'vitest';

import { VerifiedEmailGuard } from './verified-email.guard.js';

function contextWithUser(user?: { id: string; emailVerified: boolean }): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as unknown as ExecutionContext;
}

describe('VerifiedEmailGuard', () => {
  const guard = new VerifiedEmailGuard();

  it('recusa sessão sem usuário com 401', () => {
    expect(() => guard.canActivate(contextWithUser())).toThrow(
      UnauthorizedException,
    );
  });

  it('recusa usuário com e-mail não verificado com 403', () => {
    try {
      guard.canActivate(contextWithUser({ id: 'user-1', emailVerified: false }));
      expect.unreachable('deveria lançar 403');
    } catch (error) {
      expect(error).toBeInstanceOf(ForbiddenException);
      expect((error as ForbiddenException).getStatus()).toBe(403);
      expect((error as ForbiddenException).message).toBe(
        'Confirme seu e-mail para continuar.',
      );
    }
  });

  it('libera usuário com e-mail verificado', () => {
    expect(
      guard.canActivate(contextWithUser({ id: 'user-1', emailVerified: true })),
    ).toBe(true);
  });
});

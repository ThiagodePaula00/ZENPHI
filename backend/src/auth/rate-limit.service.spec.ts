import { HttpException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';

import { AuthRateLimiter } from './rate-limit.service.js';

describe('AuthRateLimiter', () => {
  it('bloqueia depois de 5 falhas e informa Retry-After', () => {
    const limiter = new AuthRateLimiter();
    const keys = ['email:teste@zenphi.test'];

    for (let attempt = 0; attempt < 5; attempt += 1) {
      limiter.check(keys);
      limiter.fail(keys);
    }

    try {
      limiter.check(keys);
      expect.unreachable('deveria lançar 429');
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);

      const exception = error as HttpException;

      expect(exception.getStatus()).toBe(429);

      const body = exception.getResponse() as { retryAfter?: number };

      expect(body.retryAfter).toBeGreaterThan(0);
    }
  });

  it('libera o contador depois de um login bem-sucedido', () => {
    const limiter = new AuthRateLimiter();
    const keys = ['ip:127.0.0.1'];

    limiter.fail(keys);
    limiter.fail(keys);
    limiter.reset(keys);

    expect(() => limiter.check(keys)).not.toThrow();
  });
});

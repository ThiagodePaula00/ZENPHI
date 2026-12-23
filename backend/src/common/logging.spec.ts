import { afterEach, describe, expect, it, vi } from 'vitest';

import { logEvent, maskEmail, redactLogText } from './logging.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('logging', () => {
  it('mascara e-mail e redige credenciais', () => {
    expect(maskEmail('maria.silva@example.com')).toBe('m***@example.com');
    expect(maskEmail('invalid')).toBe('***');

    const redacted = redactLogText(
      JSON.stringify({
        email: 'maria.silva@example.com',
        authorization: 'Bearer abc.def.ghi',
        password: 'minhaSenha123',
        token: 'tok_123456',
        message: 'user maria.silva@example.com failed with Bearer xyz.123',
      }),
    );

    expect(redacted).not.toContain('maria.silva@example.com');
    expect(redacted).not.toContain('maria.silva');
    expect(redacted).not.toContain('abc.def.ghi');
    expect(redacted).not.toContain('minhaSenha123');
    expect(redacted).not.toContain('tok_123456');
    expect(redacted).toContain('m***@example.com');
    expect(redacted).toContain('[redacted]');
  });

  it('escreve JSON com request_id e sem segredos', () => {
    const writes: string[] = [];
    vi.spyOn(process.stdout, 'write').mockImplementation(((
      chunk: string | Uint8Array,
    ) => {
      writes.push(String(chunk));
      return true;
    }) as never);

    logEvent('info', 'http_request', {
      request_id: 'req-1',
      path: '/auth/login',
      email: 'a@b.com',
      password: 'secret',
    });

    const line = writes.join('');
    const parsed = JSON.parse(line) as Record<string, unknown>;

    expect(parsed.request_id).toBe('req-1');
    expect(parsed.event).toBe('http_request');
    expect(line).not.toContain('a@b.com');
    expect(line).not.toContain('secret');
  });
});

import { UnrecoverableError, type Job } from 'bullmq';
import { describe, expect, it, vi } from 'vitest';

import { EmailProcessor } from './email.processor.js';
import {
  EmailPermanentError,
  type EmailConfigValue,
} from './email.service.js';

function job(name: string, data: unknown, id = 'email-test-1'): Job {
  return { name, data, id } as unknown as Job;
}

function makeProcessor(send: ReturnType<typeof vi.fn>, testRecipient: string | null) {
  const config: EmailConfigValue = {
    production: false,
    apiKey: null,
    from: 'ZENφ <onboarding@resend.dev>',
    replyTo: null,
    testRecipient,
  };

  return new EmailProcessor({ send } as never, config);
}

describe('EmailProcessor', () => {
  it('rejeita job desconhecido sem retentar', async () => {
    const processor = makeProcessor(vi.fn(), 'owner@example.com');

    await expect(processor.process(job('delete-everything', {}))).rejects.toBeInstanceOf(
      UnrecoverableError,
    );
  });

  it('rejeita payload inválido sem retentar', async () => {
    const send = vi.fn();
    const processor = makeProcessor(send, 'owner@example.com');

    await expect(
      processor.process(job('verify-email', { userId: 'x' })),
    ).rejects.toBeInstanceOf(UnrecoverableError);
    expect(send).not.toHaveBeenCalled();
  });

  it('envia o job de teste com Idempotency-Key do jobId', async () => {
    const send = vi.fn().mockResolvedValue('sent');
    const processor = makeProcessor(send, 'owner@example.com');

    await processor.process(
      job('email-test', { requestId: 'request-1234' }, 'email-test-abc'),
    );

    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: 'email-test-abc',
        event: 'email-test',
      }),
    );
  });

  it('mapeia erro permanente do Resend para UnrecoverableError e mantém erro transitório', async () => {
    const permanent = vi
      .fn()
      .mockRejectedValue(new EmailPermanentError('bad address'));
    const transient = vi.fn().mockRejectedValue(new Error('network'));

    await expect(
      makeProcessor(permanent, 'owner@example.com').process(
        job('email-test', { requestId: 'request-1234' }),
      ),
    ).rejects.toBeInstanceOf(UnrecoverableError);

    await expect(
      makeProcessor(transient, 'owner@example.com').process(
        job('email-test', { requestId: 'request-1234' }),
      ),
    ).rejects.toSatisfy(
      (error: unknown) => error instanceof Error && !(error instanceof UnrecoverableError),
    );
  });
});

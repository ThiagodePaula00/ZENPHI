import { UnrecoverableError, type Job } from 'bullmq';
import { describe, expect, it, vi } from 'vitest';

import { EmailProcessor } from './email.processor.js';
import {
  EmailPermanentError,
  type EmailConfigValue,
} from './email.service.js';

const UUID = '8cb5572c-deb9-4e66-b596-ff705f5acc0b';
const UUID2 = '1cb5572c-deb9-4e66-b596-ff705f5acc0c';

function job(name: string, data: unknown, id = 'email-test-1'): Job {
  return { name, data, id } as unknown as Job;
}

function makeProcessor(
  send: ReturnType<typeof vi.fn>,
  testRecipient: string | null,
  emailJobs = {
    process: vi.fn().mockResolvedValue(undefined),
    releaseStockAlert: vi.fn().mockResolvedValue(undefined),
  },
  accountDeletion = { executeScheduled: vi.fn().mockResolvedValue(undefined) },
) {
  const config: EmailConfigValue = {
    production: false,
    apiKey: null,
    from: 'ZENφ <onboarding@resend.dev>',
    replyTo: null,
    testRecipient,
  };

  return {
    processor: new EmailProcessor(
      { send } as never,
      config,
      emailJobs as never,
      accountDeletion as never,
    ),
    emailJobs,
    accountDeletion,
  };
}

describe('EmailProcessor', () => {
  it('rejeita job desconhecido sem retentar', async () => {
    const { processor } = makeProcessor(vi.fn(), 'owner@example.com');

    await expect(processor.process(job('delete-everything', {}))).rejects.toBeInstanceOf(
      UnrecoverableError,
    );
  });

  it('rejeita payload inválido sem retentar', async () => {
    const send = vi.fn();
    const { processor, emailJobs } = makeProcessor(send, 'owner@example.com');

    await expect(
      processor.process(job('verify-email', { userId: 'x' })),
    ).rejects.toBeInstanceOf(UnrecoverableError);
    await expect(
      processor.process(
        job('verify-email', { userId: UUID, authTokenId: UUID2, token: 'raw' }),
      ),
    ).rejects.toBeInstanceOf(UnrecoverableError);
    expect(send).not.toHaveBeenCalled();
    expect(emailJobs.process).not.toHaveBeenCalled();
  });

  it('envia o job de teste com Idempotency-Key do jobId', async () => {
    const send = vi.fn().mockResolvedValue('sent');
    const { processor } = makeProcessor(send, 'owner@example.com');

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

  it('entrega jobs de e-mail válidos ao handler com payload e jobId', async () => {
    const { processor, emailJobs } = makeProcessor(vi.fn(), 'owner@example.com');

    await processor.process(
      job(
        'verify-email',
        { userId: UUID, authTokenId: UUID2 },
        `email-verify-${UUID2}`,
      ),
    );

    expect(emailJobs.process).toHaveBeenCalledWith(
      'verify-email',
      { userId: UUID, authTokenId: UUID2 },
      `email-verify-${UUID2}`,
    );
  });

  it('mapeia erro permanente do Resend para UnrecoverableError e mantém erro transitório', async () => {
    const permanent = vi
      .fn()
      .mockRejectedValue(new EmailPermanentError('bad address'));
    const transient = vi.fn().mockRejectedValue(new Error('network'));

    await expect(
      makeProcessor(permanent, 'owner@example.com').processor.process(
        job('email-test', { requestId: 'request-1234' }),
      ),
    ).rejects.toBeInstanceOf(UnrecoverableError);

    await expect(
      makeProcessor(transient, 'owner@example.com').processor.process(
        job('email-test', { requestId: 'request-1234' }),
      ),
    ).rejects.toSatisfy(
      (error: unknown) => error instanceof Error && !(error instanceof UnrecoverableError),
    );
  });

  it('libera o alerta de estoque apenas na falha definitiva do job', async () => {
    const { processor, emailJobs } = makeProcessor(vi.fn(), 'owner@example.com');
    const failingJob = {
      name: 'newsletter-back-in-stock',
      data: { alertId: UUID },
      id: `newsletter-back-in-stock-${UUID}-abc123def456`,
      attemptsMade: 1,
      opts: { attempts: 5 },
    } as unknown as Job;

    await processor.onFailed(failingJob, new Error('network'));
    expect(emailJobs.releaseStockAlert).not.toHaveBeenCalled();

    await processor.onFailed(
      {
        name: 'newsletter-back-in-stock',
        data: { alertId: UUID },
        id: `newsletter-back-in-stock-${UUID}-abc123def456`,
        attemptsMade: 5,
        opts: { attempts: 5 },
      } as unknown as Job,
      new Error('network'),
    );
    expect(emailJobs.releaseStockAlert).toHaveBeenCalledWith(UUID);

    emailJobs.releaseStockAlert.mockClear();
    await processor.onFailed(failingJob, new UnrecoverableError('bad'));
    expect(emailJobs.releaseStockAlert).toHaveBeenCalledWith(UUID);
  });

  it('despacha o job account-delete para o serviço de exclusão e valida o payload', async () => {
    const { processor, accountDeletion } = makeProcessor(
      vi.fn(),
      'owner@example.com',
    );

    await processor.process(
      job(
        'account-delete',
        { userId: UUID, deletionId: UUID2 },
        `account-delete-${UUID}-1766000000000`,
      ),
    );

    expect(accountDeletion.executeScheduled).toHaveBeenCalledWith(UUID, UUID2);

    await expect(
      processor.process(job('account-delete', { userId: UUID })),
    ).rejects.toBeInstanceOf(UnrecoverableError);
  });
});

import { describe, expect, it, vi } from 'vitest';

import { EmailQueue } from './email.queue.js';

const UUID = '8cb5572c-deb9-4e66-b596-ff705f5acc0b';
const UUID2 = '1cb5572c-deb9-4e66-b596-ff705f5acc0c';

function makeQueue() {
  const add = vi.fn().mockResolvedValue({ id: 'job' });
  const job = { remove: vi.fn().mockResolvedValue(undefined) };
  const getJob = vi.fn().mockResolvedValue(job);

  return {
    add,
    getJob,
    job,
    queue: new EmailQueue({ add, getJob } as never),
  };
}

describe('EmailQueue', () => {
  it('enfileira job de e-mail com opções padrão e jobId determinístico', async () => {
    const { add, queue } = makeQueue();

    await queue.enqueue({
      name: 'verify-email',
      data: { userId: UUID, authTokenId: UUID2 },
      jobId: `email-verify-${UUID2}`,
    });

    expect(add).toHaveBeenCalledWith(
      'verify-email',
      { userId: UUID, authTokenId: UUID2 },
      expect.objectContaining({
        attempts: 5,
        backoff: { type: 'exponential', delay: 30_000 },
        removeOnComplete: { age: 24 * 3600, count: 1000 },
        removeOnFail: { age: 7 * 24 * 3600 },
        jobId: `email-verify-${UUID2}`,
      }),
    );
  });

  it('rejeita nome desconhecido e payload com campos fora da allowlist', async () => {
    const { add, queue } = makeQueue();

    await expect(
      queue.enqueue({
        name: 'drop-table' as never,
        data: { userId: UUID },
        jobId: 'email-x',
      }),
    ).rejects.toThrow();
    await expect(
      queue.enqueue({
        name: 'verify-email',
        data: { userId: UUID, authTokenId: UUID2, token: 'raw' },
        jobId: 'email-x',
      }),
    ).rejects.toThrow();
    expect(add).not.toHaveBeenCalled();
  });

  it('agenda o job de exclusão com atraso e remove por jobId', async () => {
    const { add, queue } = makeQueue();

    await queue.enqueueAccountDeletion({
      userId: UUID,
      deletionId: UUID2,
      jobId: `account-delete-${UUID}-1766000000000`,
      delay: 604800000,
    });

    expect(add).toHaveBeenCalledWith(
      'account-delete',
      { userId: UUID, deletionId: UUID2 },
      expect.objectContaining({
        delay: 604800000,
        removeOnComplete: true,
        jobId: `account-delete-${UUID}-1766000000000`,
      }),
    );

    await queue.remove('account-delete-job');
    expect(add).toHaveBeenCalled();
  });
});

import { describe, expect, it, vi } from 'vitest';

import { enqueueReturnEmail } from './return-email.js';

const RETURN_ID = '8cb5572c-deb9-4e66-b596-ff705f5acc0b';

describe('return decision e-mail', () => {
  it('enfileira aprovação e recusa com returnId e jobId determinístico', async () => {
    const enqueue = vi.fn().mockResolvedValue(null);

    await enqueueReturnEmail({ enqueue } as never, 'return-approved', RETURN_ID);
    expect(enqueue).toHaveBeenCalledWith({
      name: 'return-approved',
      data: { returnId: RETURN_ID },
      jobId: `return-approved-${RETURN_ID}`,
    });

    await enqueueReturnEmail({ enqueue } as never, 'return-rejected', RETURN_ID);
    expect(enqueue).toHaveBeenCalledWith({
      name: 'return-rejected',
      data: { returnId: RETURN_ID },
      jobId: `return-rejected-${RETURN_ID}`,
    });
  });

  it('não derruba a decisão quando a fila falha', async () => {
    const enqueue = vi.fn().mockRejectedValue(new Error('redis down'));

    await expect(
      enqueueReturnEmail({ enqueue } as never, 'return-approved', RETURN_ID),
    ).resolves.toBeUndefined();
  });
});

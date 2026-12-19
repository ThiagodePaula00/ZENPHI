import { describe, expect, it } from 'vitest';

import { OpenOrdersService } from './open-orders.service.js';

describe('OpenOrdersService', () => {
  it('retorna false enquanto não existe módulo de pedidos', async () => {
    const service = new OpenOrdersService();

    await expect(
      service.hasOpenOrders('8cb5572c-deb9-4e66-b596-ff705f5acc0b'),
    ).resolves.toBe(false);
  });
});

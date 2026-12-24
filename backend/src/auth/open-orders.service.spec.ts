import { describe, expect, it } from 'vitest';

import { OpenOrdersService } from './open-orders.service.js';

function serviceWith(rows: unknown[]) {
  let lastSql = '';
  let lastParams: unknown[] = [];
  const dataSource = {
    query: async (sql: string, params: unknown[]) => {
      lastSql = sql;
      lastParams = params;
      return rows;
    },
  } as never;

  return { service: new OpenOrdersService(dataSource), sql: () => lastSql, params: () => lastParams };
}

describe('OpenOrdersService', () => {
  it('bloqueia a exclusão quando existe pedido em aberto', async () => {
    const { service, sql } = serviceWith([{ '?column?': 1 }]);

    await expect(
      service.hasOpenOrders('8cb5572c-deb9-4e66-b596-ff705f5acc0b'),
    ).resolves.toBe(true);
    expect(sql()).toContain(
      "status IN ('pending_payment', 'paid', 'processing', 'shipped')",
    );
  });

  it('libera a exclusão quando não existe pedido em aberto', async () => {
    const { service, params } = serviceWith([]);

    await expect(
      service.hasOpenOrders('8cb5572c-deb9-4e66-b596-ff705f5acc0b'),
    ).resolves.toBe(false);
    expect(params()).toEqual(['8cb5572c-deb9-4e66-b596-ff705f5acc0b']);
  });
});

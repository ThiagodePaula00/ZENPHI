import { describe, expect, it, vi } from 'vitest';

import { OrdersService } from './orders.service.js';

describe('OrdersService agent order status', () => {
  it('consulta pedidos filtrando sempre pelo user_id e normaliza o código', async () => {
    const dataSource = {
      query: vi.fn().mockResolvedValue([]),
      transaction: vi.fn(),
    };
    const service = new OrdersService(
      dataSource as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );

    await service.listAgentOrderStatus('user-1', 'zen-abc123def4');

    expect(dataSource.query).toHaveBeenCalledWith(
      expect.stringContaining('WHERE o.user_id = $1 AND o.code = $2'),
      ['user-1', 'ZEN-ABC123DEF4'],
    );
  });

  it('sem código lista os últimos 5 pedidos do usuário autenticado', async () => {
    const dataSource = {
      query: vi.fn().mockResolvedValue([]),
      transaction: vi.fn(),
    };
    const service = new OrdersService(
      dataSource as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );

    await service.listAgentOrderStatus('user-1', null);

    const [sql, params] = dataSource.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('WHERE o.user_id = $1');
    expect(sql).not.toContain('o.code = $2');
    expect(sql).toContain('LIMIT 5');
    expect(params).toEqual(['user-1']);
  });
});

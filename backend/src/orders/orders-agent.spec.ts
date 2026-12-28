import { describe, expect, it, vi } from 'vitest';

import {
  OrdersService,
  safeMercadoPagoInitPoint,
} from './orders.service.js';

const ORDER_ID = '1cb5572c-deb9-4e66-b596-ff705f5acc0c';
const PAYMENT_ID = '2cb5572c-deb9-4e66-b596-ff705f5acc0d';
const OWNER = { id: 'user-1', email: 'cliente@example.com', name: 'Cliente' };

function makeOrders(provider: 'mercadopago' | 'simulated', dispatchResult: unknown) {
  const dataSource = {
    query: vi.fn().mockResolvedValue([]),
    transaction: vi.fn(async (run: (manager: unknown) => Promise<unknown>) =>
      run({}),
    ),
  };
  const payments = {
    providerName: provider,
    dispatch: vi.fn().mockResolvedValue(dispatchResult),
  };
  const locks = {
    acquire: vi.fn().mockResolvedValue(async () => undefined),
  };
  const gateway = { emitOrderNew: vi.fn() };
  const service = new OrdersService(
    dataSource as never,
    payments as never,
    locks as never,
    gateway as never,
    {} as never,
    {} as never,
    {} as never,
  );
  const createOrder = vi.fn().mockResolvedValue({
    orderId: ORDER_ID,
    code: 'ZEN-ABC123DEF4',
    totalCents: 25980,
    paymentId: PAYMENT_ID,
  });
  (service as unknown as { createOrder: typeof createOrder }).createOrder =
    createOrder;

  return { service, dataSource, payments, locks, gateway, createOrder };
}

describe('OrdersService agent checkout', () => {
  it('cria Preference real do Mercado Pago sem aceitar preço ou itens externos', async () => {
    const initPoint =
      'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=123';
    const { service, payments, dataSource, gateway, createOrder } = makeOrders(
      'mercadopago',
      {
        providerPaymentId: 'pref-123',
        status: 'pending',
        actionType: 'checkout_url',
        actionCode: initPoint,
      },
    );

    const result = await service.createAgentCheckout(OWNER);

    expect(createOrder).toHaveBeenCalledWith(
      expect.anything(),
      'user-1',
      'card',
      expect.stringMatching(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
      ),
      null,
    );
    expect(payments.dispatch).toHaveBeenCalledWith(
      { id: ORDER_ID, code: 'ZEN-ABC123DEF4' },
      { id: PAYMENT_ID, amountCents: 25980 },
      {
        method: 'card',
        payerEmail: OWNER.email,
        payerName: OWNER.name,
      },
    );
    expect(payments.dispatch.mock.calls[0][2]).not.toHaveProperty('card');
    expect(result).toEqual({
      preferenceId: 'pref-123',
      initPoint,
      orderId: ORDER_ID,
      total: 25980,
      code: 'ZEN-ABC123DEF4',
      provider: 'mercadopago',
    });
    expect(gateway.emitOrderNew).toHaveBeenCalledWith(ORDER_ID, 'user-1');
    expect(dataSource.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO admin_notifications'),
      expect.any(Array),
    );
  });

  it('no modo simulado devolve initPoint interno da página de pagamento', async () => {
    const { service, payments } = makeOrders('simulated', {
      providerPaymentId: 'sim_1',
      status: 'pending',
      actionType: 'pix_code',
      actionCode: 'ZENPHI-SIM-PIX-abc',
    });

    const result = await service.createAgentCheckout(OWNER);

    expect(payments.dispatch).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ method: 'pix' }),
    );
    expect(result).toEqual({
      preferenceId: 'sim_1',
      initPoint: `/pedidos/${ORDER_ID}`,
      orderId: ORDER_ID,
      total: 25980,
      code: 'ZEN-ABC123DEF4',
      provider: 'simulated',
    });
  });

  it('recusa initPoint do Mercado Pago fora do domínio permitido', async () => {
    const { service, locks } = makeOrders('mercadopago', {
      providerPaymentId: 'pref-123',
      status: 'pending',
      actionType: 'checkout_url',
      actionCode: 'https://evil.example/checkout',
    });

    await expect(service.createAgentCheckout(OWNER)).rejects.toThrow(
      'Não foi possível gerar o pagamento agora',
    );
    expect(locks.acquire).toHaveBeenCalledWith('checkout', 'user-1');
  });

  it('valida URLs de checkout do Mercado Pago', () => {
    expect(
      safeMercadoPagoInitPoint(
        'https://sandbox.mercadopago.com.br/checkout/v1/redirect?pref_id=1',
      ),
    ).not.toBeNull();
    expect(
      safeMercadoPagoInitPoint('https://mercadopago.com.evil.com/checkout'),
    ).toBeNull();
    expect(
      safeMercadoPagoInitPoint('javascript:alert(1)'),
    ).toBeNull();
    expect(safeMercadoPagoInitPoint(undefined)).toBeNull();
  });
});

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

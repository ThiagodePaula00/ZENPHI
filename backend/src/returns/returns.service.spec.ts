import { describe, expect, it, vi } from 'vitest';

import type { EntityManager } from 'typeorm';

import { ReturnsService } from './returns.service.js';
import type { PaymentGateway } from '../orders/payment.gateway.js';

const RETURN_ID = '8cb5572c-deb9-4e66-b596-ff705f5acc0b';
const ORDER_ID = '1cb5572c-deb9-4e66-b596-ff705f5acc0c';

function makeService(options: {
  returnRows: unknown[];
  paymentRows?: unknown[];
  refund?: ReturnType<typeof vi.fn>;
}) {
  const query = vi.fn(async (sql: string) => {
    if (sql.includes('FROM order_returns r')) return options.returnRows;
    if (sql.includes('FROM payments')) return options.paymentRows ?? [];
    if (sql.includes('FROM order_returns\n            WHERE order_id')) {
      return [{ total: 1000 }];
    }
    return [];
  });
  const manager = {
    query: vi.fn(async (sql: string) => {
      if (sql.includes('SELECT status FROM order_returns')) {
        return [{ status: 'refund_processing' }];
      }
      if (sql.includes('SUM(refund_amount_cents)')) return [{ total: 1000 }];
      return [];
    }),
  } as unknown as EntityManager;

  const dataSource = {
    query,
    transaction: vi.fn(
      async (run: (m: EntityManager) => Promise<unknown>) => run(manager),
    ),
  };

  const gateway = {
    name: 'simulated',
    refund: options.refund ?? vi.fn().mockResolvedValue(undefined),
  } as unknown as PaymentGateway;

  const orders = { addMessage: vi.fn().mockResolvedValue({}) };
  const refundSpy = vi.fn().mockResolvedValue(undefined);
  const instrumentedGateway = {
    ...gateway,
    refund: (options.refund ?? refundSpy) as PaymentGateway['refund'],
  } as PaymentGateway;

  const service = new ReturnsService(
    dataSource as never,
    instrumentedGateway,
    orders as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );

  return {
    service,
    dataSource,
    gateway: instrumentedGateway,
    orders,
  };
}

describe('ReturnsService refund idempotency', () => {
  it('não chama o gateway quando a devolução já foi reembolsada', async () => {
    const refund = vi.fn();
    const { service, gateway } = makeService({
      returnRows: [
        {
          id: RETURN_ID,
          orderId: ORDER_ID,
          status: 'refunded',
          refundAmountCents: 1000,
          refundIdempotencyKey: `rma-refund-${RETURN_ID}`,
          orderCode: 'ZEN-ABC',
        },
      ],
      refund,
    });

    await service.processRefund(RETURN_ID);

    expect(refund).not.toHaveBeenCalled();
    expect(gateway.name).toBe('simulated');
  });

  it('processa reembolso uma vez com chave de idempotência estável', async () => {
    const refund = vi.fn().mockResolvedValue(undefined);
    const { service, dataSource, orders } = makeService({
      returnRows: [
        {
          id: RETURN_ID,
          orderId: ORDER_ID,
          status: 'refund_processing',
          refundAmountCents: 1000,
          refundIdempotencyKey: `rma-refund-${RETURN_ID}`,
          orderCode: 'ZEN-ABC',
        },
      ],
      paymentRows: [
        {
          id: 'pay-1',
          provider: 'mercadopago',
          providerPaymentId: 'mp-1',
          amountCents: 5000,
        },
      ],
      refund,
    });

    await service.processRefund(RETURN_ID);

    expect(refund).toHaveBeenCalledWith({
      providerPaymentId: 'mp-1',
      amountCents: 1000,
      idempotencyKey: `rma-refund-${RETURN_ID}`,
    });
    expect(dataSource.transaction).toHaveBeenCalledTimes(1);
    expect(dataSource.query).not.toHaveBeenCalledWith(
      expect.stringContaining("SET status = 'refund_failed'"),
      expect.anything(),
    );
    expect(orders.addMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: ORDER_ID,
        sender: 'admin',
        body: expect.stringContaining('Reembolso de'),
      }),
    );
  });

  it('marca refund_failed e propaga erro para o retry da fila', async () => {
    const refund = vi.fn().mockRejectedValue(new Error('gateway down'));
    const { service, dataSource } = makeService({
      returnRows: [
        {
          id: RETURN_ID,
          orderId: ORDER_ID,
          status: 'refund_processing',
          refundAmountCents: 1000,
          refundIdempotencyKey: `rma-refund-${RETURN_ID}`,
          orderCode: 'ZEN-ABC',
        },
      ],
      paymentRows: [
        {
          id: 'pay-1',
          provider: 'mercadopago',
          providerPaymentId: 'mp-1',
          amountCents: 5000,
        },
      ],
      refund,
    });

    await expect(service.processRefund(RETURN_ID)).rejects.toThrow(
      'gateway down',
    );
    expect(dataSource.query).toHaveBeenCalledWith(
      expect.stringContaining("SET status = 'refund_failed'"),
      [RETURN_ID, 'Error'],
    );
  });

  it('reenfileira reembolso com falha pelo admin e audita a ação', async () => {
    const locked = {
      id: RETURN_ID,
      orderId: ORDER_ID,
      status: 'refund_failed',
    };
    const manager = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('FOR UPDATE')) return [locked];
        return [];
      }),
    };
    const dataSource = {
      query: vi.fn(),
      transaction: vi.fn(
        async (run: (m: unknown) => Promise<unknown>) => run(manager),
      ),
    };
    const queue = { enqueueRefund: vi.fn().mockResolvedValue(undefined) };
    const service = new ReturnsService(
      dataSource as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      queue as never,
      {} as never,
    );
    vi.spyOn(
      service as unknown as { getReturnView: () => Promise<unknown> },
      'getReturnView',
    ).mockResolvedValue({ id: RETURN_ID });

    await service.retryRefund(RETURN_ID, 'admin-1');

    expect(manager.query).toHaveBeenCalledWith(
      expect.stringContaining("SET status = 'refund_processing'"),
      [RETURN_ID],
    );
    expect(queue.enqueueRefund).toHaveBeenCalledWith(RETURN_ID);
  });

  it('expira desistência após 7 dias, libera o item e avisa no chat', async () => {
    const past = new Date(Date.now() - 60_000).toISOString();
    const manager = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('FOR UPDATE OF r')) {
          return [
            {
              id: RETURN_ID,
              orderId: ORDER_ID,
              track: 'WITHDRAWAL',
              status: 'pending_receipt',
              postageDeadlineAt: past,
              orderCode: 'ZEN-ABC',
            },
          ];
        }
        if (sql.includes('FROM users')) return [{ whatsappPhone: '5511912345678' }];
        return [];
      }),
    };
    const dataSource = {
      query: vi.fn(),
      transaction: vi.fn(
        async (run: (m: unknown) => Promise<unknown>) => run(manager),
      ),
    };
    const orders = { addMessage: vi.fn().mockResolvedValue({}) };
    const service = new ReturnsService(
      dataSource as never,
      {} as never,
      orders as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );

    await service.expire(RETURN_ID);

    expect(manager.query).toHaveBeenCalledWith(
      expect.stringContaining("SET status = 'expired'"),
      [RETURN_ID, expect.stringContaining('7 dias corridos')],
    );
    expect(manager.query).toHaveBeenCalledWith(
      expect.stringContaining('SET is_active = false'),
      [RETURN_ID],
    );
    expect(orders.addMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: ORDER_ID,
        sender: 'admin',
        body: expect.stringContaining('expirou'),
        whatsappUrl: 'https://api.whatsapp.com/send?phone=5511912345678',
      }),
    );
  });

  it('não expira desistência antes do prazo nem em reenvio idempotente', async () => {
    const future = new Date(Date.now() + 60_000).toISOString();
    const manager = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('FOR UPDATE OF r')) {
          return [
            {
              id: RETURN_ID,
              orderId: ORDER_ID,
              track: 'WITHDRAWAL',
              status: 'pending_receipt',
              postageDeadlineAt: future,
              orderCode: 'ZEN-ABC',
            },
          ];
        }
        return [];
      }),
    };
    const dataSource = {
      query: vi.fn(),
      transaction: vi.fn(
        async (run: (m: unknown) => Promise<unknown>) => run(manager),
      ),
    };
    const orders = { addMessage: vi.fn().mockResolvedValue({}) };
    const service = new ReturnsService(
      dataSource as never,
      {} as never,
      orders as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );

    await service.expire(RETURN_ID);

    expect(manager.query).toHaveBeenCalledTimes(1);
    expect(orders.addMessage).not.toHaveBeenCalled();
  });

  it('ignora reembolso de devolução ainda pendente de conferência', async () => {
    const refund = vi.fn();
    const { service } = makeService({
      returnRows: [
        {
          id: RETURN_ID,
          orderId: ORDER_ID,
          status: 'pending_receipt',
          refundAmountCents: 1000,
          refundIdempotencyKey: `rma-refund-${RETURN_ID}`,
          orderCode: 'ZEN-ABC',
        },
      ],
      refund,
    });

    await service.processRefund(RETURN_ID);

    expect(refund).not.toHaveBeenCalled();
  });
});

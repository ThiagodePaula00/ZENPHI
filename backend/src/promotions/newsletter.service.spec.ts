import { describe, expect, it, vi } from 'vitest';

import { NewsletterService } from './newsletter.service.js';

const PRODUCT_ID = '9cb5572c-deb9-4e66-b596-ff705f5acc0b';
const ALERT_ID = 'acb5572c-deb9-4e66-b596-ff705f5acc0c';

function makeService(query: (sql: string, params?: unknown[]) => unknown) {
  const dataSource = {
    query: vi.fn(async (sql: string, params?: unknown[]) => query(sql, params)),
  };
  const emailQueue = { enqueue: vi.fn().mockResolvedValue({}) };
  const service = new NewsletterService(
    dataSource as never,
    emailQueue as never,
    {} as never,
  );

  return { service, dataSource, emailQueue };
}

describe('NewsletterService stock alerts', () => {
  it('salva o aviso e responde com a confirmação combinada', async () => {
    const { service, dataSource } = makeService((sql) => {
      if (sql.includes('FROM products')) return [{ id: PRODUCT_ID }];
      if (sql.includes('AS "hasStock"')) return [{ hasStock: false }];
      return [];
    });

    const result = await service.requestStockAlert(
      PRODUCT_ID,
      'aviso@example.com',
    );

    expect(result).toEqual({ message: 'Anotado. Avisaremos se ele retornar.' });
    expect(dataSource.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO stock_alerts'),
      [PRODUCT_ID, 'aviso@example.com'],
    );
  });

  it('não cria aviso quando o produto já está disponível', async () => {
    const { service, dataSource } = makeService((sql) => {
      if (sql.includes('FROM products')) return [{ id: PRODUCT_ID }];
      if (sql.includes('AS "hasStock"')) return [{ hasStock: true }];
      return [];
    });

    const result = await service.requestStockAlert(
      PRODUCT_ID,
      'aviso@example.com',
    );

    expect(result.message).toBe('Este produto já está disponível na loja.');
    expect(dataSource.query).not.toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO stock_alerts'),
      expect.anything(),
    );
  });

  it('reivindica alertas pendentes de forma atômica e enfileira os e-mails', async () => {
    const { service, dataSource, emailQueue } = makeService((sql) => {
      if (sql.includes('FROM products')) return [{ id: PRODUCT_ID }];
      if (sql.includes('UPDATE stock_alerts') && sql.includes('RETURNING id')) {
        return [
          [{ id: ALERT_ID }, { id: 'bcb5572c-deb9-4e66-b596-ff705f5acc0d' }],
          2,
        ];
      }
      return [];
    });

    const queued = await service.notifyBackInStock(PRODUCT_ID);

    expect(queued).toBe(2);
    expect(dataSource.query).toHaveBeenCalledWith(
      expect.stringContaining('notified_at IS NULL'),
      [PRODUCT_ID],
    );
    expect(emailQueue.enqueue).toHaveBeenCalledTimes(2);
    expect(emailQueue.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'newsletter-back-in-stock',
        data: { alertId: ALERT_ID },
        jobId: expect.stringMatching(
          /^newsletter-back-in-stock-acb5572c-deb9-4e66-b596-ff705f5acc0c-[0-9a-f]{12}$/,
        ),
      }),
    );
  });

  it('libera o alerta quando a fila falha para tentar de novo depois', async () => {
    const { service, dataSource, emailQueue } = makeService((sql) => {
      if (sql.includes('FROM products')) return [{ id: PRODUCT_ID }];
      if (sql.includes('UPDATE stock_alerts') && sql.includes('RETURNING id')) {
        return [[{ id: ALERT_ID }], 1];
      }
      return [];
    });
    emailQueue.enqueue.mockRejectedValueOnce(new Error('redis down'));

    const queued = await service.notifyBackInStock(PRODUCT_ID);

    expect(queued).toBe(0);
    expect(dataSource.query).toHaveBeenCalledWith(
      expect.stringContaining('SET notified_at = NULL'),
      [ALERT_ID],
    );
  });

  it('não enfileira nada quando o produto não está ativo', async () => {
    const { service, emailQueue } = makeService(() => []);

    const queued = await service.notifyBackInStock(PRODUCT_ID);

    expect(queued).toBe(0);
    expect(emailQueue.enqueue).not.toHaveBeenCalled();
  });
});

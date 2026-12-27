import { BadRequestException, ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import { AdminProductsService } from './admin-products.service.js';

const PRODUCT_ID = '6cb5572c-deb9-4e66-b596-ff705f5acc0b';
const VARIANT_ID = '7cb5572c-deb9-4e66-b596-ff705f5acc0c';

function makeService(options: {
  hasStock?: boolean;
  variantExists?: boolean;
  orderRows?: unknown[];
}) {
  const manager = {
    query: vi.fn(async (sql: string) => {
      if (sql.includes('SELECT id, status, is_active')) {
        return [{ id: PRODUCT_ID, status: 'active', isActive: true }];
      }
      if (sql.includes('SELECT EXISTS(')) {
        return [{ hasStock: options.hasStock ?? false }];
      }
      if (sql.includes('UPDATE product_variants')) {
        return options.variantExists === false
          ? [[], 0]
          : [[{ id: VARIANT_ID }], 1];
      }
      if (sql.includes('SELECT 1 FROM product_variants')) {
        return options.variantExists === false ? [] : [{ '?column?': 1 }];
      }
      if (sql.includes('SELECT 1 FROM order_items')) {
        return options.orderRows ?? [];
      }
      if (sql.includes('SELECT id FROM products WHERE id = $1 FOR UPDATE')) {
        return [{ id: PRODUCT_ID }];
      }
      return [];
    }),
  };
  const products = {
    findOne: vi.fn().mockResolvedValue({
      id: PRODUCT_ID,
      slug: 'produto-teste',
      name: 'Produto Teste',
      description: '',
      category: 'camisetas',
      priceCents: 1000,
      compareAtPriceCents: null,
      isFeatured: false,
      status: 'active',
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    }),
    save: vi.fn(),
  };
  const variants = {
    find: vi.fn().mockResolvedValue([
      {
        id: VARIANT_ID,
        productId: PRODUCT_ID,
        size: 'p',
        colorName: 'Preto',
        colorHex: null,
        sku: 'SKU-1',
        stockQuantity: options.hasStock ? 3 : 5,
      },
    ]),
  };
  const images = { find: vi.fn().mockResolvedValue([]) };
  const dataSource = {
    transaction: vi.fn(async (run: (m: unknown) => Promise<unknown>) =>
      run(manager),
    ),
  };
  const newsletter = {
    notifyBackInStock: vi.fn().mockResolvedValue(2),
  };
  const service = new AdminProductsService(
    products as never,
    variants as never,
    images as never,
    dataSource as never,
    newsletter as never,
  );

  return { service, manager, dataSource, newsletter };
}

describe('AdminProductsService restock', () => {
  it('soma o estoque de forma atômica e avisa os alertas ao voltar', async () => {
    const { service, manager, newsletter } = makeService({ hasStock: false });

    const result = await service.restock(PRODUCT_ID, {
      items: [{ id: VARIANT_ID, quantity: 5 }],
    });

    expect(manager.query).toHaveBeenCalledWith(
      expect.stringContaining('SET stock_quantity = stock_quantity + $3'),
      [VARIANT_ID, PRODUCT_ID, 5],
    );
    expect(newsletter.notifyBackInStock).toHaveBeenCalledWith(PRODUCT_ID);
    expect(result.notifiedAlerts).toBe(2);
    expect(result.product.stockStatus).toBe('low_stock');
  });

  it('não dispara aviso quando o produto já tinha estoque', async () => {
    const { service, newsletter } = makeService({ hasStock: true });

    const result = await service.restock(PRODUCT_ID, {
      items: [{ id: VARIANT_ID, quantity: 2 }],
    });

    expect(newsletter.notifyBackInStock).not.toHaveBeenCalled();
    expect(result.notifiedAlerts).toBe(0);
  });

  it('recusa variante repetida antes de abrir a transação', async () => {
    const { service, dataSource } = makeService({});

    await expect(
      service.restock(PRODUCT_ID, {
        items: [
          { id: VARIANT_ID, quantity: 1 },
          { id: VARIANT_ID, quantity: 2 },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it('recusa variante que não pertence ao produto', async () => {
    const { service, newsletter } = makeService({ variantExists: false });

    await expect(
      service.restock(PRODUCT_ID, {
        items: [{ id: VARIANT_ID, quantity: 1 }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(newsletter.notifyBackInStock).not.toHaveBeenCalled();
  });
});

describe('AdminProductsService remove', () => {
  it('bloqueia exclusão de produto com pedidos para preservar o histórico', async () => {
    const { service, manager } = makeService({ orderRows: [{ '?column?': 1 }] });

    await expect(service.remove(PRODUCT_ID)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(manager.query).not.toHaveBeenCalledWith(
      expect.stringContaining('DELETE FROM products'),
      expect.anything(),
    );
  });

  it('apaga produto sem pedidos', async () => {
    const { service, manager } = makeService({ orderRows: [] });

    await expect(service.remove(PRODUCT_ID)).resolves.toEqual({
      deleted: true,
    });
    expect(manager.query).toHaveBeenCalledWith(
      expect.stringContaining('DELETE FROM products'),
      [PRODUCT_ID],
    );
  });
});

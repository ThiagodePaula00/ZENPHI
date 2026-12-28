import { describe, expect, it, vi } from 'vitest';

import { AgentToolsService } from './agent-tools.service.js';
import type { AgentToolContext } from './agent.types.js';

const context: AgentToolContext = {
  userId: 'user-1',
  email: 'cliente@example.com',
  name: 'Cliente',
};

const cart = {
  items: [
    {
      id: 'item-1',
      variantId: 'variant-1',
      quantity: 2,
      productSlug: 'calca-cargo-bege',
      productName: 'Calça Cargo Bege',
      size: 'm',
      colorName: 'Bege',
      colorHex: '#d2b48c',
      imageUrl: '/uploads/calca.webp',
      unitPriceCents: 12990,
      lineTotalCents: 25980,
    },
  ],
  itemCount: 2,
  totalCents: 25980,
};

function makeTools() {
  const search = { search: vi.fn() };
  const products = { list: vi.fn(), findBySlug: vi.fn() };
  const cartService = {
    getCart: vi.fn().mockResolvedValue(cart),
    addItem: vi.fn().mockResolvedValue(cart),
    updateItem: vi.fn().mockResolvedValue(cart),
    removeItem: vi.fn().mockResolvedValue(undefined),
  };
  const orders = {
    createAgentCheckout: vi.fn(),
    listAgentOrderStatus: vi.fn(),
  };
  const service = new AgentToolsService(
    search as never,
    products as never,
    cartService as never,
    orders as never,
  );

  return { service, search, products, cartService, orders };
}

describe('AgentToolsService', () => {
  it('exposes only the four allowed tools with declarations', () => {
    const { service } = makeTools();
    const definitions = service.definitions() as { name: string }[];

    expect(definitions.map((item) => item.name)).toEqual([
      'search_products',
      'manage_cart',
      'create_checkout_preference',
      'get_order_status',
    ]);
  });

  it('search_products retorna apenas os campos permitidos e cria card de preview', async () => {
    const { service, search } = makeTools();
    search.search.mockResolvedValue({
      items: [
        {
          id: 'prod-1',
          name: 'Calça Cargo Bege',
          priceCents: 12990,
          slug: 'calca-cargo-bege',
          imageUrl: '/uploads/calca.webp',
          variants: [{ stockQuantity: 2 }, { stockQuantity: 3 }],
          secret: 'não deve sair',
        },
      ],
    });

    const outcome = await service.execute(
      'search_products',
      { query: 'calça cargo', size: 'm', categoria: 'ignore' },
      context,
    );

    expect(search.search).toHaveBeenCalledWith(
      expect.objectContaining({ q: 'calça cargo', tamanho: 'm', page: 1, limit: 6 }),
    );
    expect(outcome.result).toEqual({
      products: [
        {
          id: 'prod-1',
          name: 'Calça Cargo Bege',
          price: 12990,
          stock: 5,
          slug: 'calca-cargo-bege',
          imageUrl: '/uploads/calca.webp',
        },
      ],
    });
    expect(Object.keys((outcome.result.products as Record<string, unknown>[])[0])).toEqual([
      'id',
      'name',
      'price',
      'stock',
      'slug',
      'imageUrl',
    ]);
    expect(outcome.action).toEqual({
      type: 'PRODUCT_RESULTS',
      payload: {
        items: [
          {
            id: 'prod-1',
            name: 'Calça Cargo Bege',
            price: 12990,
            stock: 5,
            slug: 'calca-cargo-bege',
            imageUrl: '/uploads/calca.webp',
          },
        ],
      },
    });
  });

  it('manage_cart usa o userId do contexto HTTP, nunca o argumento do modelo', async () => {
    const { service, products, cartService } = makeTools();
    products.findBySlug.mockResolvedValue({
      id: 'prod-1',
      slug: 'calca-cargo-bege',
      name: 'Calça Cargo Bege',
      priceCents: 12990,
      variants: [
        {
          id: 'variant-1',
          size: 'm',
          colorName: 'Bege',
          colorHex: '#d2b48c',
          stockQuantity: 5,
          sku: 'CAL-M-BE',
        },
      ],
    });

    const outcome = await service.execute(
      'manage_cart',
      {
        action: 'add',
        productSlug: 'calca-cargo-bege',
        size: 'm',
        color: 'bege',
        quantity: 2,
        userId: 'user-atacante',
      },
      context,
    );

    expect(cartService.addItem).toHaveBeenCalledWith('user-1', 'variant-1', 2);
    expect(outcome.action).toEqual({ type: 'CART_UPDATED', payload: cart });
  });

  it('manage_cart action view consulta o carrinho do usuário do contexto', async () => {
    const { service, cartService } = makeTools();

    const outcome = await service.execute('manage_cart', { action: 'view' }, context);

    expect(cartService.getCart).toHaveBeenCalledWith('user-1');
    expect(outcome.result).toEqual({
      cart: { items: cart.items, itemCount: 2, totalCents: 25980 },
    });
    expect(outcome.action).toEqual({ type: 'CART_UPDATED', payload: cart });
  });

  it('manage_cart remove item do próprio carrinho usando slug, tamanho e cor', async () => {
    const { service, cartService } = makeTools();
    cartService.getCart.mockResolvedValueOnce(cart).mockResolvedValueOnce({
      items: [],
      itemCount: 0,
      totalCents: 0,
    });

    const outcome = await service.execute(
      'manage_cart',
      { action: 'remove', productSlug: 'calca-cargo-bege', size: 'm', color: 'Bege' },
      context,
    );

    expect(cartService.removeItem).toHaveBeenCalledWith('user-1', 'item-1');
    expect(outcome.result).toEqual({
      cart: { items: [], itemCount: 0, totalCents: 0 },
    });
  });

  it('create_checkout_preference ignora preços e itens enviados pelo LLM', async () => {
    const { service, orders } = makeTools();
    orders.createAgentCheckout.mockResolvedValue({
      preferenceId: 'pref-123',
      initPoint: 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=123',
      orderId: 'order-1',
      total: 25980,
      code: 'ZEN-ABC123DEF4',
      provider: 'mercadopago',
    });

    const outcome = await service.execute(
      'create_checkout_preference',
      {
        items: [{ id: 'fake', price: 1 }],
        total: 1,
        userId: 'outro',
      },
      context,
    );

    expect(orders.createAgentCheckout).toHaveBeenCalledTimes(1);
    expect(orders.createAgentCheckout).toHaveBeenCalledWith({
      id: 'user-1',
      email: 'cliente@example.com',
      name: 'Cliente',
    });
    expect(outcome.result).toEqual({
      preferenceId: 'pref-123',
      initPoint: 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=123',
      orderId: 'order-1',
      total: 25980,
    });
    expect(outcome.action).toEqual({
      type: 'CHECKOUT_READY',
      payload: {
        preferenceId: 'pref-123',
        initPoint: 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=123',
        orderId: 'order-1',
        total: 25980,
        code: 'ZEN-ABC123DEF4',
        provider: 'mercadopago',
      },
    });
  });

  it('get_order_status consulta apenas os pedidos do usuário autenticado', async () => {
    const { service, orders } = makeTools();
    orders.listAgentOrderStatus.mockResolvedValue([
      {
        id: 'order-1',
        code: 'ZEN-ABC123DEF4',
        status: 'paid',
        totalCents: 12990,
        currency: 'BRL',
        itemCount: 1,
        createdAt: '2026-12-28T10:00:00.000Z',
      },
    ]);

    const outcome = await service.execute(
      'get_order_status',
      { orderCode: 'zen-abc123def4', userId: 'outro' },
      context,
    );

    expect(orders.listAgentOrderStatus).toHaveBeenCalledWith(
      'user-1',
      'ZEN-ABC123DEF4',
    );
    expect(outcome.result).toEqual({
      orders: [
        expect.objectContaining({
          id: 'order-1',
          code: 'ZEN-ABC123DEF4',
          status: 'paid',
          statusLabel: 'Pagamento aprovado',
        }),
      ],
    });
    expect(outcome.action?.type).toBe('ORDER_STATUS');
  });

  it('retorna erro controlado para argumentos inválidos sem chamar services', async () => {
    const { service, orders } = makeTools();

    const outcome = await service.execute(
      'get_order_status',
      { orderCode: "ZEN-1' OR 1=1" },
      context,
    );

    expect(orders.listAgentOrderStatus).not.toHaveBeenCalled();
    expect(outcome.result).toEqual({ error: 'Código de pedido inválido.' });
  });

  it('recusa ferramenta fora da lista permitida', async () => {
    const { service } = makeTools();

    const outcome = await service.execute('delete_all_orders', {}, context);

    expect(outcome.result).toEqual({ error: 'Ferramenta não permitida.' });
  });
});

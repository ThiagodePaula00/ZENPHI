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
      'open_checkout',
      'get_order_status',
    ]);
  });

  it('orienta search_products a usar o nome do produto específico na busca', () => {
    const { service } = makeTools();
    const definitions = service.definitions() as { name: string; description?: string }[];
    const searchTool = definitions.find((item) => item.name === 'search_products');

    expect(searchTool?.description).toContain('produto específico');
    expect(searchTool?.description).toContain('query com esse termo');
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
          variants: [
            {
              size: 'm',
              colorName: 'Bege',
              colorHex: '#d2b48c',
              stockQuantity: 2,
            },
            {
              size: 'g',
              colorName: 'Preto',
              colorHex: '#111111',
              stockQuantity: 3,
            },
            {
              size: 'p',
              colorName: 'Rosa',
              colorHex: '#e8a1b0',
              stockQuantity: 0,
            },
          ],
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
          variants: [
            {
              size: 'm',
              colorName: 'Bege',
              colorHex: '#d2b48c',
              stockQuantity: 2,
            },
            {
              size: 'g',
              colorName: 'Preto',
              colorHex: '#111111',
              stockQuantity: 3,
            },
          ],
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
      'variants',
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
            variants: [
              {
                size: 'm',
                colorName: 'Bege',
                colorHex: '#d2b48c',
                stockQuantity: 2,
              },
              {
                size: 'g',
                colorName: 'Preto',
                colorHex: '#111111',
                stockQuantity: 3,
              },
            ],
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

  it('manage_cart exige tamanho e cor ao adicionar, mesmo com uma única cor disponível', async () => {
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

    const withoutSize = await service.execute(
      'manage_cart',
      { action: 'add', productSlug: 'calca-cargo-bege', color: 'Bege' },
      context,
    );
    expect(withoutSize.result).toEqual({
      error: 'Informe o produto e o tamanho.',
    });

    const withoutColor = await service.execute(
      'manage_cart',
      { action: 'add', productSlug: 'calca-cargo-bege', size: 'm' },
      context,
    );
    expect(withoutColor.result).toEqual({ error: 'Informe a cor.' });
    expect(cartService.addItem).not.toHaveBeenCalled();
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

  it('manage_cart limita o total do item ao estoque considerando o que já está no carrinho', async () => {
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
          stockQuantity: 3,
          sku: 'CAL-M-BE',
        },
      ],
    });

    const outcome = await service.execute(
      'manage_cart',
      { action: 'add', productSlug: 'calca-cargo-bege', size: 'm', color: 'Bege', quantity: 2 },
      context,
    );

    expect(outcome.result).toEqual({
      error: 'Estoque insuficiente: restam 1 unidade além das 2 que já estão no carrinho.',
    });
    expect(cartService.addItem).not.toHaveBeenCalled();
  });

  it('manage_cart recusa alterar quantidade acima do estoque', async () => {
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
          stockQuantity: 3,
          sku: 'CAL-M-BE',
        },
      ],
    });

    const outcome = await service.execute(
      'manage_cart',
      { action: 'update', productSlug: 'calca-cargo-bege', size: 'm', color: 'Bege', quantity: 5 },
      context,
    );

    expect(outcome.result).toEqual({
      error: 'Estoque insuficiente: restam 3 unidades.',
    });
    expect(cartService.updateItem).not.toHaveBeenCalled();
  });

  it('open_checkout leva à tela de pagamento com o total do carrinho real', async () => {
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
      'open_checkout',
      {
        items: [{ id: 'fake', price: 1 }],
        total: 1,
        userId: 'outro',
      },
      context,
    );

    expect(cartService.getCart).toHaveBeenCalledWith('user-1');
    expect(outcome.result).toEqual({
      checkoutUrl: '/checkout',
      total: 25980,
      itemCount: 2,
    });
    expect(outcome.action).toEqual({
      type: 'CHECKOUT_READY',
      payload: {
        initPoint: '/checkout',
        total: 25980,
        itemCount: 2,
      },
    });
  });

  it('open_checkout bloqueia itens sem cor ou sem tamanho', async () => {
    const { service, cartService } = makeTools();
    cartService.getCart.mockResolvedValueOnce({
      ...cart,
      items: [{ ...cart.items[0], colorName: "", size: "m" }],
    });

    const outcome = await service.execute('open_checkout', {}, context);

    expect(outcome.result).toEqual({
      error: 'Informe a cor e o tamanho de todos os itens antes de finalizar a compra.',
    });
    expect(outcome.action).toBeUndefined();
  });

  it('open_checkout bloqueia item sem estoque suficiente', async () => {
    const { service, products, cartService } = makeTools();
    cartService.getCart.mockResolvedValueOnce(cart);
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
          stockQuantity: 1,
          sku: 'CAL-M-BE',
        },
      ],
    });

    const outcome = await service.execute('open_checkout', {}, context);

    expect(outcome.result).toEqual({
      error: 'Estoque insuficiente para Calça Cargo Bege (M · Bege): restam 1 unidade.',
    });
    expect(outcome.action).toBeUndefined();
  });

  it('open_checkout pede para adicionar itens quando o carrinho está vazio', async () => {
    const { service, cartService } = makeTools();
    cartService.getCart.mockResolvedValueOnce({
      items: [],
      itemCount: 0,
      totalCents: 0,
    });

    const outcome = await service.execute('open_checkout', {}, context);

    expect(outcome.result).toEqual({
      error: 'Seu carrinho está vazio. Adicione um produto antes de finalizar a compra.',
    });
    expect(outcome.action).toBeUndefined();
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

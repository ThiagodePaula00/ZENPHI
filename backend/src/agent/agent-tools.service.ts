import { BadRequestException, HttpException, Injectable } from '@nestjs/common';

import { CartService, type CartView } from '../cart/cart.service.js';
import { ProductsService } from '../catalog/products.service.js';
import { SearchService } from '../catalog/search.service.js';
import {
  isProductCategory,
  isProductSize,
  PRODUCT_CATEGORIES,
  PRODUCT_SIZES,
  type OrderStatus,
  type ProductCategory,
  type ProductSize,
} from '../database/enums.js';
import { ORDER_STATUS_LABELS } from '../orders/order-status.js';
import { OrdersService } from '../orders/orders.service.js';
import type {
  AgentAction,
  AgentCheckoutPayload,
  AgentOrderStatus,
  AgentProduct,
  AgentToolContext,
  AgentToolOutcome,
} from './agent.types.js';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ORDER_CODE_PATTERN = /^ZEN-[A-Z0-9]{4,20}$/;
const MAX_SEARCH_RESULTS = 6;

function unitLabel(count: number): string {
  return `${count} ${count === 1 ? 'unidade' : 'unidades'}`;
}

function sameText(a: string, b: string): boolean {
  const normalize = (value: string) =>
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLocaleLowerCase('pt-BR');

  return normalize(a) === normalize(b);
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function optionalString(
  args: Record<string, unknown>,
  key: string,
  maxLength: number,
): string | null {
  const value = args[key];

  if (value === undefined || value === null || value === '') return null;

  if (typeof value !== 'string') {
    throw new BadRequestException(`Argumento ${key} inválido.`);
  }

  const trimmed = value.trim();

  if (trimmed.length === 0) return null;

  if (trimmed.length > maxLength) {
    throw new BadRequestException(`Argumento ${key} muito longo.`);
  }

  return trimmed;
}

function optionalQuantity(
  args: Record<string, unknown>,
  required: boolean,
): number {
  const value = args.quantity;

  if (value === undefined || value === null) {
    if (required) throw new BadRequestException('Informe a quantidade.');
    return 1;
  }

  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > 10
  ) {
    throw new BadRequestException('A quantidade deve ser um inteiro de 1 a 10.');
  }

  return value;
}

function optionalSize(
  args: Record<string, unknown>,
): ProductSize | null {
  const value = args.size;

  if (value === undefined || value === null || value === '') return null;

  if (typeof value !== 'string' || !isProductSize(value.trim().toLowerCase())) {
    throw new BadRequestException('Tamanho inválido.');
  }

  return value.trim().toLowerCase() as ProductSize;
}

function optionalCategory(
  args: Record<string, unknown>,
): ProductCategory | null {
  const value = args.category;

  if (value === undefined || value === null || value === '') return null;

  if (typeof value !== 'string' || !isProductCategory(value.trim().toLowerCase())) {
    throw new BadRequestException('Categoria inválida.');
  }

  return value.trim().toLowerCase() as ProductCategory;
}

function optionalBoolean(
  args: Record<string, unknown>,
  key: string,
): boolean | undefined {
  const value = args[key];

  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'boolean') {
    throw new BadRequestException(`Argumento ${key} inválido.`);
  }

  return value;
}

function optionalSort(
  args: Record<string, unknown>,
): 'recentes' | 'preco-asc' | 'preco-desc' {
  const value = args.sort;

  if (value === 'price_asc') return 'preco-asc';
  if (value === 'price_desc') return 'preco-desc';

  return 'recentes';
}

function toAgentProduct(product: {
  id: string;
  name: string;
  priceCents: number;
  slug: string;
  imageUrl: string | null;
  variants: {
    size: ProductSize;
    colorName: string;
    colorHex: string | null;
    stockQuantity: number;
  }[];
}): AgentProduct {
  return {
    id: product.id,
    name: product.name,
    price: product.priceCents,
    stock: product.variants.reduce(
      (sum, variant) => sum + Math.max(0, variant.stockQuantity),
      0,
    ),
    slug: product.slug,
    imageUrl: product.imageUrl,
    variants: product.variants
      .filter((variant) => variant.stockQuantity > 0)
      .map(({ size, colorName, colorHex, stockQuantity }) => ({
        size,
        colorName,
        colorHex,
        stockQuantity,
      })),
  };
}

function toolErrorMessage(error: HttpException): string {
  const response = error.getResponse();

  if (typeof response === 'string') return response;

  if (response && typeof response === 'object' && 'message' in response) {
    const message = (response as { message?: unknown }).message;

    if (typeof message === 'string' && message.length > 0) return message;

    if (Array.isArray(message) && typeof message[0] === 'string') {
      return message[0];
    }
  }

  return 'Não foi possível concluir a ação.';
}

@Injectable()
export class AgentToolsService {
  constructor(
    private readonly search: SearchService,
    private readonly products: ProductsService,
    private readonly cart: CartService,
    private readonly orders: OrdersService,
  ) {}

  definitions(): unknown[] {
    return [
      {
        name: 'search_products',
        description:
          'Busca produtos ativos no catálogo real da loja. Retorna id, name, price (em centavos), stock, slug, imageUrl e variações disponíveis em estoque (tamanho, cor e quantidade). Use query vazia para listar os produtos mais recentes. Quando o pedido citar ou sugerir um produto específico (ex.: boné, cinto, meia), use query com esse termo para retornar só ele; use category sozinha apenas para listar a categoria inteira.',
        parameters: {
          type: 'OBJECT',
          properties: {
            query: {
              type: 'STRING',
              description: 'Termos de busca, por exemplo "calça cargo bege".',
            },
            category: {
              type: 'STRING',
              enum: [...PRODUCT_CATEGORIES],
            },
            size: {
              type: 'STRING',
              enum: [...PRODUCT_SIZES],
            },
            promo: {
              type: 'BOOLEAN',
              description: 'true para retornar apenas produtos em promoção.',
            },
            sort: {
              type: 'STRING',
              enum: ['relevance', 'price_asc', 'price_desc'],
            },
          },
        },
      },
      {
        name: 'manage_cart',
        description:
          'Consulta, adiciona, altera a quantidade ou remove itens do carrinho do usuário autenticado e retorna o carrinho atualizado. Use action view para consultar o carrinho atual. Para adicionar use productSlug, size e color. Para alterar ou remover use itemId ou productSlug + size (+ color).',
        parameters: {
          type: 'OBJECT',
          properties: {
            action: {
              type: 'STRING',
              enum: ['view', 'add', 'update', 'remove'],
            },
            productSlug: { type: 'STRING' },
            size: { type: 'STRING', enum: [...PRODUCT_SIZES] },
            color: { type: 'STRING' },
            quantity: { type: 'INTEGER', minimum: 1, maximum: 10 },
            itemId: {
              type: 'STRING',
              description: 'Id do item no carrinho, quando já conhecido.',
            },
          },
          required: ['action'],
        },
      },
      {
        name: 'open_checkout',
        description:
          'Abre a tela de pagamento da loja a partir do carrinho real do banco. Exige que os itens tenham cor e tamanho definidos. Retorna o link /checkout, a quantidade de itens e o total (em centavos). Chame somente quando o usuário pedir para finalizar a compra e já tiver informado cor e tamanho.',
        parameters: {
          type: 'OBJECT',
          properties: {},
        },
      },
      {
        name: 'get_order_status',
        description:
          'Consulta o status atualizado dos pedidos do usuário autenticado diretamente no banco. Informe orderCode para um pedido específico ou omita para listar os pedidos recentes.',
        parameters: {
          type: 'OBJECT',
          properties: {
            orderCode: {
              type: 'STRING',
              description: 'Código do pedido, por exemplo ZEN-ABC123DEF4.',
            },
          },
        },
      },
    ];
  }

  async execute(
    name: string,
    rawArgs: unknown,
    context: AgentToolContext,
  ): Promise<AgentToolOutcome> {
    const args = asRecord(rawArgs);

    try {
      switch (name) {
        case 'search_products':
          return await this.searchProducts(args);
        case 'manage_cart':
          return await this.manageCart(args, context);
        case 'open_checkout':
          return await this.openCheckout(context);
        case 'get_order_status':
          return await this.getOrderStatus(args, context);
        default:
          throw new BadRequestException('Ferramenta não permitida.');
      }
    } catch (error) {
      if (error instanceof HttpException) {
        return { result: { error: toolErrorMessage(error) } };
      }

      throw error;
    }
  }

  private async searchProducts(
    args: Record<string, unknown>,
  ): Promise<AgentToolOutcome> {
    const query = optionalString(args, 'query', 80);
    const category = optionalCategory(args);
    const size = optionalSize(args);
    const promo = optionalBoolean(args, 'promo');
    const ordenar = optionalSort(args);

    let items: Parameters<typeof toAgentProduct>[0][];

    if (query) {
      const result = await this.search.search({
        q: query,
        ...(category ? { categoria: category } : {}),
        ...(size ? { tamanho: size } : {}),
        ...(promo !== undefined ? { promo } : {}),
        ordenar,
        page: 1,
        limit: MAX_SEARCH_RESULTS,
      });
      items = result.items;
    } else {
      const result = await this.products.list({
        ...(category ? { categoria: category } : {}),
        ...(size ? { tamanho: size } : {}),
        ...(promo !== undefined ? { promo } : {}),
        ordenar,
        page: 1,
        limit: MAX_SEARCH_RESULTS,
      });
      items = result.items;
    }

    const products = items.slice(0, MAX_SEARCH_RESULTS).map(toAgentProduct);
    const action: AgentAction | undefined =
      products.length > 0
        ? { type: 'PRODUCT_RESULTS', payload: { items: products } }
        : undefined;

    return {
      result: { products },
      ...(action ? { action } : {}),
    };
  }

  private async manageCart(
    args: Record<string, unknown>,
    context: AgentToolContext,
  ): Promise<AgentToolOutcome> {
    const action = args.action;

    if (action === 'view') {
      const cart = await this.cart.getCart(context.userId);

      return {
        result: { cart: this.cartForTool(cart) },
        action: { type: 'CART_UPDATED', payload: cart },
      };
    }

    if (action !== 'add' && action !== 'update' && action !== 'remove') {
      throw new BadRequestException('Ação de carrinho inválida.');
    }

    let cart: CartView;

    if (action === 'add') {
      const productSlug = optionalString(args, 'productSlug', 160);
      const size = optionalSize(args);
      const color = optionalString(args, 'color', 60);
      const quantity = optionalQuantity(args, false);

      if (!productSlug || !size) {
        throw new BadRequestException('Informe o produto e o tamanho.');
      }

      if (!color) {
        throw new BadRequestException('Informe a cor.');
      }

      const product = await this.products.findBySlug(productSlug);
      const forSize = product.variants.filter(
        (variant) => variant.size === size && variant.stockQuantity > 0,
      );
      const candidates = forSize.filter((variant) =>
        sameText(variant.colorName, color),
      );

      if (candidates.length === 0) {
        const colors = Array.from(
          new Set(forSize.map((variant) => variant.colorName)),
        );

        throw new BadRequestException(
          colors.length > 0
            ? `Sem estoque nessa cor. Cores disponíveis no tamanho ${size.toUpperCase()}: ${colors.join(', ')}.`
            : `Tamanho ${size.toUpperCase()} indisponível para este produto.`,
        );
      }

      if (candidates.length > 1) {
        throw new BadRequestException(
          'Há mais de uma variação disponível para essa cor e tamanho. Tente novamente pelo item do carrinho.',
        );
      }

      const variant = candidates[0];
      const currentCart = await this.cart.getCart(context.userId);
      const existingQuantity =
        currentCart.items.find((item) => item.variantId === variant.id)
          ?.quantity ?? 0;
      const available = variant.stockQuantity - existingQuantity;

      if (quantity > available) {
        throw new BadRequestException(
          existingQuantity > 0
            ? `Estoque insuficiente: restam ${unitLabel(Math.max(0, available))} além das ${existingQuantity} que já estão no carrinho.`
            : `Estoque insuficiente: restam ${unitLabel(variant.stockQuantity)}.`,
        );
      }

      cart = await this.cart.addItem(context.userId, variant.id, quantity);
    } else {
      const line = await this.findCartLine(args, context);
      const quantity = optionalQuantity(args, action === 'update');

      if (action === 'update') {
        const product = await this.products.findBySlug(line.productSlug);
        const variant = product.variants.find(
          (item) => item.id === line.variantId,
        );

        if (!variant) {
          throw new BadRequestException('Variação do item não encontrada.');
        }

        if (quantity > variant.stockQuantity) {
          throw new BadRequestException(
            `Estoque insuficiente: restam ${unitLabel(variant.stockQuantity)}.`,
          );
        }

        cart = await this.cart.updateItem(context.userId, line.id, quantity);
      } else {
        await this.cart.removeItem(context.userId, line.id);
        cart = await this.cart.getCart(context.userId);
      }
    }

    return {
      result: { cart: this.cartForTool(cart) },
      action: { type: 'CART_UPDATED', payload: cart },
    };
  }

  private async findCartLine(
    args: Record<string, unknown>,
    context: AgentToolContext,
  ): Promise<CartView['items'][number]> {
    const itemId = optionalString(args, 'itemId', 40);
    const cart = await this.cart.getCart(context.userId);

    if (itemId) {
      if (!UUID_PATTERN.test(itemId)) {
        throw new BadRequestException('Item do carrinho inválido.');
      }

      const line = cart.items.find((item) => item.id === itemId);

      if (!line) throw new BadRequestException('Item não encontrado no carrinho.');

      return line;
    }

    const productSlug = optionalString(args, 'productSlug', 160);
    const size = optionalSize(args);
    const color = optionalString(args, 'color', 60);

    if (!productSlug || !size) {
      throw new BadRequestException(
        'Informe o item do carrinho ou o produto e o tamanho.',
      );
    }

    const candidates = cart.items.filter(
      (item) =>
        item.productSlug === productSlug &&
        item.size === size &&
        (!color || sameText(item.colorName, color)),
    );

    if (candidates.length === 0) {
      throw new BadRequestException('Item não encontrado no carrinho.');
    }

    if (candidates.length > 1) {
      throw new BadRequestException(
        'Há mais de um item com essas opções. Informe a cor ou o itemId.',
      );
    }

    return candidates[0];
  }

  private cartForTool(cart: CartView): Record<string, unknown> {
    return {
      items: cart.items,
      itemCount: cart.itemCount,
      totalCents: cart.totalCents,
    };
  }

  private async openCheckout(
    context: AgentToolContext,
  ): Promise<AgentToolOutcome> {
    const cart = await this.cart.getCart(context.userId);

    if (cart.items.length === 0) {
      throw new BadRequestException(
        'Seu carrinho está vazio. Adicione um produto antes de finalizar a compra.',
      );
    }

    if (
      cart.items.some(
        (item) =>
          item.size.trim().length === 0 || item.colorName.trim().length === 0,
      )
    ) {
      throw new BadRequestException(
        'Informe a cor e o tamanho de todos os itens antes de finalizar a compra.',
      );
    }

    for (const item of cart.items) {
      const product = await this.products.findBySlug(item.productSlug);
      const variant = product.variants.find(
        (candidate) => candidate.id === item.variantId,
      );

      if (!variant) {
        throw new BadRequestException(
          `O item ${item.productName} não está mais disponível. Remova-o do carrinho antes de finalizar a compra.`,
        );
      }

      if (item.quantity > variant.stockQuantity) {
        throw new BadRequestException(
          `Estoque insuficiente para ${item.productName} (${item.size.toUpperCase()} · ${item.colorName}): restam ${unitLabel(variant.stockQuantity)}.`,
        );
      }
    }

    const payload: AgentCheckoutPayload = {
      initPoint: '/checkout',
      total: cart.totalCents,
      itemCount: cart.itemCount,
    };

    return {
      result: {
        checkoutUrl: '/checkout',
        total: cart.totalCents,
        itemCount: cart.itemCount,
      },
      action: { type: 'CHECKOUT_READY', payload },
    };
  }

  private async getOrderStatus(
    args: Record<string, unknown>,
    context: AgentToolContext,
  ): Promise<AgentToolOutcome> {
    const rawCode = optionalString(args, 'orderCode', 40);
    const orderCode = rawCode?.toUpperCase() ?? null;

    if (orderCode && !ORDER_CODE_PATTERN.test(orderCode)) {
      throw new BadRequestException('Código de pedido inválido.');
    }

    const rows = await this.orders.listAgentOrderStatus(
      context.userId,
      orderCode,
    );
    const orders: AgentOrderStatus[] = rows.map((row) => ({
      id: row.id,
      code: row.code,
      status: row.status,
      statusLabel:
        ORDER_STATUS_LABELS[row.status as OrderStatus] ?? row.status,
      totalCents: row.totalCents,
      currency: row.currency,
      itemCount: row.itemCount,
      createdAt: row.createdAt,
    }));

    return {
      result: { orders },
      action: { type: 'ORDER_STATUS', payload: { orders } },
    };
  }
}

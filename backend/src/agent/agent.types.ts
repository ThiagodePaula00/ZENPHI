import type { ProductCategory, ProductSize } from '../database/enums.js';

export type AgentProduct = {
  id: string;
  name: string;
  price: number;
  stock: number;
  slug: string;
  imageUrl: string | null;
  variants: {
    size: ProductSize;
    colorName: string;
    colorHex: string | null;
    stockQuantity: number;
  }[];
};

export type AgentOrderStatus = {
  id: string;
  code: string;
  status: string;
  statusLabel: string;
  totalCents: number;
  currency: string;
  itemCount: number;
  createdAt: string | Date;
};

export type AgentCheckoutPayload = {
  initPoint: string;
  total: number;
  itemCount: number;
};

export type AgentAction =
  | { type: 'CART_UPDATED'; payload: unknown }
  | { type: 'CHECKOUT_READY'; payload: AgentCheckoutPayload }
  | { type: 'ORDER_STATUS'; payload: { orders: AgentOrderStatus[] } }
  | { type: 'PRODUCT_RESULTS'; payload: { items: AgentProduct[] } };

export type AgentChatResponse = {
  reply: string;
  remainingTurns: number;
  action?: AgentAction;
};

export type AgentToolContext = {
  userId: string;
  email: string;
  name: string;
};

export type AgentToolOutcome = {
  result: Record<string, unknown>;
  action?: AgentAction;
};

export type AgentSearchArgs = {
  query?: string;
  category?: ProductCategory;
  size?: ProductSize;
};

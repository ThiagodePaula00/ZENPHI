import type { ProductSize } from "./api";
import { ApiError, bootstrapAuth, getAccessToken } from "./auth";

export const AGENT_MAX_LENGTH = 250;

export const AGENT_QUICK_ACTIONS: { label: string; message: string }[] = [
  { label: "Ver produtos", message: "Quais produtos vocês têm disponíveis?" },
  { label: "Meu carrinho", message: "Como está meu carrinho?" },
  {
    label: "Status do pedido",
    message: "Qual é o status do meu último pedido?",
  },
  { label: "Finalizar compra", message: "Quero finalizar a compra" },
];

export type AgentProduct = {
  id: string;
  name: string;
  price: number;
  stock: number;
  slug: string;
  imageUrl: string | null;
};

export type AgentCartItem = {
  id: string;
  variantId: string;
  quantity: number;
  productSlug: string;
  productName: string;
  size: ProductSize;
  colorName: string;
  colorHex?: string | null;
  imageUrl: string | null;
  unitPriceCents: number;
  lineTotalCents: number;
};

export type AgentCart = {
  items: AgentCartItem[];
  itemCount: number;
  totalCents: number;
};

export type AgentOrder = {
  id: string;
  code: string;
  status: string;
  statusLabel: string;
  totalCents: number;
  currency?: string;
  itemCount: number;
  createdAt: string;
};

export type AgentCheckoutPayload = {
  preferenceId: string;
  initPoint: string;
  orderId: string;
  total: number;
  code?: string;
  provider?: string;
};

export type AgentAction =
  | { type: "CART_UPDATED"; payload: AgentCart }
  | { type: "CHECKOUT_READY"; payload: AgentCheckoutPayload }
  | { type: "ORDER_STATUS"; payload: { orders: AgentOrder[] } }
  | { type: "PRODUCT_RESULTS"; payload: { items: AgentProduct[] } };

export type AgentChatResponse = {
  reply: string;
  remainingTurns: number;
  action?: AgentAction;
};

function messageFrom(data: unknown, fallback: string): string {
  if (data && typeof data === "object" && "message" in data) {
    const message = (data as { message?: unknown }).message;

    if (typeof message === "string") return message;
    if (Array.isArray(message) && typeof message[0] === "string") {
      return message[0];
    }
  }

  return fallback;
}

async function send(message: string, sessionId: string): Promise<Response> {
  const headers: Record<string, string> = {
    accept: "application/json",
    "content-type": "application/json",
  };
  const token = getAccessToken();

  if (token) headers.authorization = `Bearer ${token}`;

  return fetch("/api/agent/chat", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers,
    body: JSON.stringify({ message, sessionId }),
  });
}

export async function sendAgentMessage(
  message: string,
  sessionId: string,
): Promise<AgentChatResponse> {
  let response: Response;

  try {
    response = await send(message, sessionId);

    if (response.status === 401 && getAccessToken()) {
      const renewed = await bootstrapAuth();
      if (renewed) response = await send(message, sessionId);
    }
  } catch {
    throw new ApiError("Não foi possível conectar. Tente novamente.", 0);
  }

  const data: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    throw new ApiError(
      messageFrom(data, "Não foi possível falar com o assistente agora."),
      response.status,
    );
  }

  if (
    !data ||
    typeof data !== "object" ||
    typeof (data as { reply?: unknown }).reply !== "string"
  ) {
    throw new ApiError("Resposta inválida do assistente.", 502);
  }

  const payload = data as AgentChatResponse;

  return {
    ...payload,
    remainingTurns:
      typeof payload.remainingTurns === "number" ? payload.remainingTurns : 0,
  };
}

const INTERNAL_ORDER_PATH =
  /^\/pedidos\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Only the internal order payment page (exact /pedidos/<uuid> path) and
 * Mercado Pago HTTPS URLs without credentials can open from a card.
 */
export function safeCheckoutDestination(value: string): string | null {
  if (typeof value !== "string") return null;

  const trimmed = value.trim();

  if (trimmed.length === 0 || trimmed.length > 2048) return null;
  if (INTERNAL_ORDER_PATH.test(trimmed)) return trimmed;

  if (!trimmed.startsWith("https://")) return null;

  try {
    const url = new URL(trimmed);

    if (url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
    if (!/(?:^|\.)mercadopago\.com(?:\.br)?$/i.test(url.hostname)) {
      return null;
    }

    return url.toString();
  } catch {
    return null;
  }
}

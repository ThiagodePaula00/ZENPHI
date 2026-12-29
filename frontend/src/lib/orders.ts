import type { ProductSize } from "./api";
import { apiFetch } from "./auth";
import type { OrderReturn } from "./returns";

export type OrderStatus =
  | "pending_payment"
  | "payment_failed"
  | "paid"
  | "processing"
  | "shipped"
  | "delivered"
  | "canceled"
  | "expired";

export type PaymentMethod = "card" | "pix" | "boleto";
export type PaymentStatus =
  "pending" | "succeeded" | "failed" | "canceled" | "refunded";

export type OrderItem = {
  reviewed?: boolean;
  id: string;
  productSlug: string;
  productName: string;
  size: ProductSize;
  colorName: string;
  imageUrl: string | null;
  unitPriceCents: number;
  quantity: number;
  lineTotalCents: number;
};

export type OrderPayment = {
  id: string;
  method: PaymentMethod;
  status: PaymentStatus;
  amountCents: number;
  provider: string;
  actionType: string | null;
  actionCode: string | null;
  cardLast4: string | null;
  failureCode: string | null;
  failureMessage: string | null;
  createdAt: string;
};

export type OrderEvent = {
  status: OrderStatus;
  createdAt: string;
};

export type OrderMessage = {
  id: string;
  sender: "user" | "admin";
  body: string;
  attachments?: string[];
  whatsappUrl?: string | null;
  createdAt: string;
  readAt: string | null;
};

export type OrderCustomer = {
  id: string;
  name: string;
  email: string;
};

export type OrderDetail = {
  id: string;
  code: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentProvider: string;
  subtotalCents: number;
  totalCents: number;
  couponCode: string | null;
  discountCents: number;
  currency: string;
  paidAt: string | null;
  canceledAt: string | null;
  deliveredAt: string | null;
  createdAt: string;
  updatedAt: string;
  items: OrderItem[];
  events: OrderEvent[];
  payments: OrderPayment[];
  messages: OrderMessage[];
  returns: OrderReturn[];
  canCancel: boolean;
  canRetryPayment: boolean;
  canRequestReturn: boolean;
  returnDeadlineAt: string | null;
  returnCompleted: boolean;
  customer?: OrderCustomer | null;
};

export type OrderSummary = {
  reviewTarget?: { id: string; productSlug: string } | null;
  id: string;
  code: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  totalCents: number;
  createdAt: string;
  itemCount: number;
  imageUrl: string | null;
  canCancel: boolean;
  canRetryPayment: boolean;
};

export type AdminOrderSummary = OrderSummary & {
  customerId: string | null;
  customerName: string | null;
  customerEmail: string | null;
  unreadMessages: number;
};

export type AdminOrderList = {
  items: AdminOrderSummary[];
  total: number;
  page: number;
  limit: number;
};

export type CheckoutResult = {
  order: OrderDetail;
  checkoutUrl: string | null;
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending_payment: "Aguardando pagamento",
  payment_failed: "Pagamento recusado",
  paid: "Pagamento aprovado",
  processing: "Em separação",
  shipped: "Enviado",
  delivered: "Entregue",
  canceled: "Cancelado",
  expired: "Expirado",
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  card: "Cartão de crédito",
  pix: "Pix",
  boleto: "Boleto",
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  pending: "Pendente",
  succeeded: "Aprovado",
  failed: "Recusado",
  canceled: "Cancelado",
  refunded: "Estornado",
};

/** Order tracking stages. There is no address: delivery is arranged offline. */
export const FULFILLMENT_STEPS: { status: OrderStatus; label: string }[] = [
  { status: "paid", label: "Pagamento aprovado" },
  { status: "processing", label: "Em separação" },
  { status: "shipped", label: "Enviado" },
  { status: "delivered", label: "Entregue" },
];

export const ORDER_STATUSES: OrderStatus[] = [
  "pending_payment",
  "payment_failed",
  "paid",
  "processing",
  "shipped",
  "delivered",
  "canceled",
  "expired",
];

export function isPaidOrderStatus(status: OrderStatus): boolean {
  return (
    status === "paid" ||
    status === "processing" ||
    status === "shipped" ||
    status === "delivered"
  );
}

export function fulfillmentStepIndex(status: OrderStatus): number {
  return FULFILLMENT_STEPS.findIndex((step) => step.status === status);
}

export function formatOrderDate(value: string | null): string {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

export function nextTrackingLabel(status: OrderStatus): string | null {
  const index = fulfillmentStepIndex(status);

  if (index < 0 || index >= FULFILLMENT_STEPS.length - 1) return null;

  return FULFILLMENT_STEPS[index + 1]?.label ?? null;
}

export async function checkoutOrder(
  body: {
    method: PaymentMethod;
    card?: unknown;
    couponCode?: string;
    buyNowVariantId?: string;
  },
  idempotencyKey: string,
): Promise<CheckoutResult> {
  return apiFetch<CheckoutResult>("/orders/checkout", {
    method: "POST",
    body,
    headers: { "idempotency-key": idempotencyKey },
  });
}

export async function payOrder(
  orderId: string,
  body: { method?: PaymentMethod; card?: unknown },
  idempotencyKey: string,
): Promise<CheckoutResult> {
  return apiFetch<CheckoutResult>(`/orders/${orderId}/pay`, {
    method: "POST",
    body,
    headers: { "idempotency-key": idempotencyKey },
  });
}

export function reviewHref(item: { id: string; productSlug: string }): string {
  return `/produto/${encodeURIComponent(item.productSlug)}?item=${encodeURIComponent(item.id)}#avaliar-produto`;
}

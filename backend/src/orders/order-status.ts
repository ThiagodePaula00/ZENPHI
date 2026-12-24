import type { OrderStatus } from '../database/enums.js';

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending_payment: 'Aguardando pagamento',
  payment_failed: 'Pagamento recusado',
  paid: 'Pagamento aprovado',
  processing: 'Em separação',
  shipped: 'Enviado',
  delivered: 'Entregue',
  canceled: 'Cancelado',
  expired: 'Expirado',
};

/** Paid order stages, in order. Used by the admin advance and the simulation. */
export const FULFILLMENT_FLOW: OrderStatus[] = [
  'paid',
  'processing',
  'shipped',
  'delivered',
];

export const PAID_STATUSES: OrderStatus[] = [
  'paid',
  'processing',
  'shipped',
  'delivered',
];

/** Statuses that still block account deletion. */
export const OPEN_STATUSES: OrderStatus[] = [
  'pending_payment',
  'paid',
  'processing',
  'shipped',
];

/** The user (or admin) can cancel until the order is shipped. */
export const CANCELABLE_STATUSES: OrderStatus[] = [
  'pending_payment',
  'payment_failed',
  'paid',
  'processing',
];

export function nextFulfillmentStatus(current: OrderStatus): OrderStatus | null {
  const index = FULFILLMENT_FLOW.indexOf(current);

  if (index < 0 || index === FULFILLMENT_FLOW.length - 1) return null;

  return FULFILLMENT_FLOW[index + 1] ?? null;
}

export function canUserCancel(status: OrderStatus): boolean {
  return CANCELABLE_STATUSES.includes(status);
}

export function canRetryPayment(status: OrderStatus): boolean {
  return status === 'payment_failed';
}

export function isPaidStatus(status: OrderStatus): boolean {
  return PAID_STATUSES.includes(status);
}

export function isOpenStatus(status: OrderStatus): boolean {
  return OPEN_STATUSES.includes(status);
}

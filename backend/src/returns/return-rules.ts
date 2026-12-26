import type {
  OrderStatus,
  ReturnRejectionCode,
  ReturnStatus,
  ReturnTrack,
} from '../database/enums.js';

export const DEFAULT_RETURN_WINDOW_DAYS = 30;
export const DEFAULT_RETURN_POSTAGE_DAYS = 7;
export const MAX_RETURN_PHOTOS = 4;
export const TEST_RETURN_ADDRESS =
  'Rua Zenphi, número 1618 (endereço de teste — loja ainda não existente)';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const ADMIN_REJECTION_CODES: readonly ReturnRejectionCode[] = [
  'DEFECT_NOT_PROVEN',
  'INSPECTION_FAILED',
  'OTHER',
];

const ACTIVE_STATUSES: readonly ReturnStatus[] = [
  'pending_receipt',
  'refund_processing',
  'refund_failed',
];

export type ReturnEligibility =
  | { eligible: true; deadlineAt: string; reason: 'ok' }
  | {
      eligible: false;
      deadlineAt: string | null;
      reason: 'status' | 'missing_delivery' | 'window_expired';
    };

/**
 * A return can be opened only for delivered orders and until
 * deliveredAt + windowDays (default 30). The server clock is the reference.
 */
export function returnEligibility(input: {
  status: OrderStatus;
  deliveredAt: Date | string | null;
  now?: Date;
  windowDays?: number;
}): ReturnEligibility {
  if (input.status !== 'delivered') {
    return { eligible: false, deadlineAt: null, reason: 'status' };
  }

  if (!input.deliveredAt) {
    return { eligible: false, deadlineAt: null, reason: 'missing_delivery' };
  }

  const delivered = new Date(input.deliveredAt);

  if (Number.isNaN(delivered.getTime())) {
    return { eligible: false, deadlineAt: null, reason: 'missing_delivery' };
  }

  const days = input.windowDays ?? DEFAULT_RETURN_WINDOW_DAYS;
  const now = input.now ?? new Date();
  const deadline = new Date(delivered.getTime() + days * 24 * 60 * 60 * 1000);

  if (now.getTime() > deadline.getTime()) {
    return {
      eligible: false,
      deadlineAt: deadline.toISOString(),
      reason: 'window_expired',
    };
  }

  return { eligible: true, deadlineAt: deadline.toISOString(), reason: 'ok' };
}

export type ReturnRefundSummary = {
  status: ReturnStatus;
  refundAmountCents: number;
  items: readonly { orderItemId: string; quantity: number }[];
};

/**
 * True when a finalized refund (`refunded`) already covers every order item or
 * the full paid amount. In that case a new return must stay blocked.
 */
export function isOrderFullyRefunded(input: {
  items: readonly { id: string; quantity: number }[];
  returns: readonly ReturnRefundSummary[];
  totalCents: number;
}): boolean {
  const refunded = input.returns.filter((item) => item.status === 'refunded');

  if (refunded.length === 0) return false;

  if (input.totalCents > 0) {
    const amount = refunded.reduce(
      (sum, item) => sum + item.refundAmountCents,
      0,
    );

    if (amount >= input.totalCents) return true;
  }

  if (input.items.length === 0) return false;

  const byItem = new Map<string, number>();

  for (const ret of refunded) {
    for (const line of ret.items) {
      byItem.set(
        line.orderItemId,
        (byItem.get(line.orderItemId) ?? 0) + line.quantity,
      );
    }
  }

  return input.items.every(
    (item) => (byItem.get(item.id) ?? 0) >= item.quantity,
  );
}

/** Postage deadline for withdrawal returns (7 calendar days by default). */
export function postageDeadline(
  now: Date = new Date(),
  postageDays: number = DEFAULT_RETURN_POSTAGE_DAYS,
): Date {
  return new Date(now.getTime() + postageDays * 24 * 60 * 60 * 1000);
}

export function isValidReturnTrack(value: unknown): value is ReturnTrack {
  return value === 'WITHDRAWAL' || value === 'DEFECT';
}

export function isValidReturnReason(
  track: ReturnTrack,
  code: unknown,
): boolean {
  if (typeof code !== 'string') return false;

  if (track === 'WITHDRAWAL') {
    return [
      'SIZE_TOO_SMALL_OR_LARGE',
      'WRONG_VARIANT_PICKED',
      'CHANGED_MIND',
      'NOT_AS_EXPECTED_STYLE',
      'OTHER_WITHDRAWAL',
    ].includes(code);
  }

  return [
    'DAMAGED_ITEM',
    'WRONG_ITEM_SENT',
    'MISSING_PARTS',
    'OTHER_DEFECT',
  ].includes(code);
}

export function isValidAdminRejectionCode(
  value: unknown,
): value is ReturnRejectionCode {
  return (
    typeof value === 'string' &&
    (ADMIN_REJECTION_CODES as readonly string[]).includes(value)
  );
}

export type ParsedReturnItem = { orderItemId: string; quantity: number };

/**
 * Strict parser for the multipart `items` field. Unknown keys, duplicate
 * items, non-UUID ids and quantities outside 1..10 are rejected.
 */
export function parseReturnItems(
  raw: unknown,
):
  | { ok: true; items: ParsedReturnItem[] }
  | { ok: false; error: string } {
  let value: unknown = raw;

  if (typeof raw === 'string') {
    if (raw.length > 4000) {
      return { ok: false, error: 'Lista de itens inválida.' };
    }

    try {
      value = JSON.parse(raw);
    } catch {
      return { ok: false, error: 'Lista de itens inválida.' };
    }
  }

  if (!Array.isArray(value) || value.length === 0 || value.length > 20) {
    return { ok: false, error: 'Selecione ao menos um item para devolver.' };
  }

  const seen = new Set<string>();
  const items: ParsedReturnItem[] = [];

  for (const entry of value) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return { ok: false, error: 'Lista de itens inválida.' };
    }

    const record = entry as Record<string, unknown>;
    const keys = Object.keys(record);

    if (
      keys.length !== 2 ||
      !keys.includes('orderItemId') ||
      !keys.includes('quantity')
    ) {
      return { ok: false, error: 'Lista de itens inválida.' };
    }

    const orderItemId = record.orderItemId;
    const quantity = record.quantity;

    if (typeof orderItemId !== 'string' || !UUID_PATTERN.test(orderItemId)) {
      return { ok: false, error: 'Item do pedido inválido.' };
    }

    if (
      typeof quantity !== 'number' ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 10
    ) {
      return { ok: false, error: 'Quantidade de devolução inválida.' };
    }

    const normalized = orderItemId.toLowerCase();

    if (seen.has(normalized)) {
      return { ok: false, error: 'Item repetido na solicitação.' };
    }

    seen.add(normalized);
    items.push({ orderItemId: normalized, quantity });
  }

  return { ok: true, items };
}

/**
 * Validates the admin WhatsApp setting. Empty or null clears it. Only digits
 * (with optional +, spaces, dashes, parentheses and dots in the input) are
 * accepted, 10 to 15 digits with a non-zero country code. The URL is built
 * on the server from the digits, never from a client-supplied link.
 */
export function parseWhatsappPhone(
  raw: unknown,
): { ok: true; phone: string | null } | { ok: false } {
  if (raw === null || raw === undefined) return { ok: true, phone: null };
  if (typeof raw !== 'string') return { ok: false };

  const trimmed = raw.trim();

  if (trimmed === '') return { ok: true, phone: null };
  if (trimmed.length > 30) return { ok: false };
  if (!/^[+0-9\s().-]+$/.test(trimmed)) return { ok: false };

  const digits = trimmed.replace(/\D/g, '');

  if (!/^[1-9][0-9]{9,14}$/.test(digits)) return { ok: false };

  return { ok: true, phone: digits };
}

export function whatsappLink(phone: string | null | undefined): string | null {
  const parsed = parseWhatsappPhone(phone ?? null);

  if (!parsed.ok || !parsed.phone) return null;

  return `https://api.whatsapp.com/send?phone=${parsed.phone}`;
}

/**
 * Proportional refund of one order item, respecting the order-level coupon
 * discount. Discount is shared by line total, then by returned quantity.
 * Money stays in integer cents.
 */
export function refundLineCents(input: {
  lineTotalCents: number;
  quantity: number;
  selectedQuantity: number;
  subtotalCents: number;
  discountCents: number;
}): number {
  const {
    lineTotalCents,
    quantity,
    selectedQuantity,
    subtotalCents,
    discountCents,
  } = input;

  if (
    !Number.isInteger(lineTotalCents) ||
    !Number.isInteger(quantity) ||
    !Number.isInteger(selectedQuantity) ||
    !Number.isInteger(subtotalCents) ||
    !Number.isInteger(discountCents) ||
    lineTotalCents < 0 ||
    quantity < 1 ||
    selectedQuantity < 1 ||
    selectedQuantity > quantity ||
    subtotalCents <= 0 ||
    discountCents < 0 ||
    discountCents > subtotalCents
  ) {
    return 0;
  }

  const discountShare = Math.round(
    (discountCents * lineTotalCents) / subtotalCents,
  );
  const netLine = Math.max(0, lineTotalCents - discountShare);
  const refund = Math.round((netLine * selectedQuantity) / quantity);

  return Math.min(netLine, Math.max(0, refund));
}

export const RETURN_TRANSITIONS: Record<ReturnStatus, readonly ReturnStatus[]> = {
  pending_receipt: ['refund_processing', 'rejected', 'expired'],
  refund_processing: ['refunded', 'refund_failed'],
  refund_failed: ['refund_processing', 'refunded'],
  refunded: [],
  rejected: [],
  expired: [],
};

export function canTransitionReturn(
  from: ReturnStatus,
  to: ReturnStatus,
): boolean {
  return RETURN_TRANSITIONS[from]?.includes(to) ?? false;
}

export function isActiveReturnStatus(status: ReturnStatus): boolean {
  return ACTIVE_STATUSES.includes(status);
}

export function shouldProcessRefund(status: ReturnStatus): boolean {
  return status === 'refund_processing' || status === 'refund_failed';
}

export function refundIdempotencyKey(returnId: string): string {
  return `rma-refund-${returnId}`;
}

export function expireJobId(returnId: string): string {
  return `return-expire-${returnId}`;
}

export function refundJobId(returnId: string): string {
  return `return-refund-${returnId}`;
}

export function expireDelayMs(deadline: Date | string, now = Date.now()): number {
  const target = new Date(deadline).getTime();

  if (!Number.isFinite(target)) {
    throw new Error('Prazo de postagem inválido.');
  }

  return Math.max(0, target - now);
}

/**
 * Chat message for a rejected or expired return. The WhatsApp sentence is
 * added only when a valid link exists; the same link is stored on the message
 * so the button shows only when configured.
 */
export function buildRejectionMessage(input: {
  orderCode: string;
  track: ReturnTrack;
  code: ReturnRejectionCode;
  reason: string;
  hasWhatsapp: boolean;
}): string {
  const code = input.orderCode;

  let intro: string;

  if (input.code === 'DEFECT_NOT_PROVEN') {
    intro = `Seu pedido de devolução/reembolso do pedido ${code} não foi aceito porque o defeito não ficou comprovado.`;
  } else if (input.code === 'DEADLINE_EXPIRED') {
    intro = `O prazo de 7 dias corridos para postagem do pedido ${code} expirou e a solicitação de devolução não foi aceita.`;
  } else {
    intro = `Seu pedido de devolução/reembolso do pedido ${code} foi recusado.`;
  }

  const reason = input.reason.trim().slice(0, 800);
  const reasonPart = reason ? ` Motivo: ${reason}` : '';
  const contact = input.hasWhatsapp
    ? ' Se quiser contestar novamente, fale com a loja pelo WhatsApp.'
    : ' Se quiser contestar, responda por aqui.';

  return `${intro}${reasonPart}${contact}`.slice(0, 2000);
}

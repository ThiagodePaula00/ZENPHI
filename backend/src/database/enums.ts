export const PRODUCT_CATEGORIES = [
  'camisetas',
  'calcas',
  'casacos',
  'shorts',
  'acessorios',
] as const;

export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

export const PRODUCT_SIZES = ['pp', 'p', 'm', 'g', 'gg', 'u'] as const;

export type ProductSize = (typeof PRODUCT_SIZES)[number];

export const CATEGORY_LABELS: Record<ProductCategory, string> = {
  camisetas: 'Camisetas',
  calcas: 'Calças',
  casacos: 'Casacos',
  shorts: 'Shorts',
  acessorios: 'Acessórios',
};

export const PRODUCT_STATUSES = ['draft', 'active', 'archived'] as const;

export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const USER_ROLES = ['user', 'admin'] as const;

export type UserRole = (typeof USER_ROLES)[number];

export const AUTH_TOKEN_TYPES = [
  'verify_email',
  'email_change',
  'password_reset',
  'account_delete_confirm',
  'account_delete_cancel',
] as const;

export type AuthTokenType = (typeof AUTH_TOKEN_TYPES)[number];

export const ACCOUNT_DELETION_STATUSES = [
  'pending',
  'scheduled',
  'canceled',
  'executed',
  'blocked',
] as const;

export type AccountDeletionStatus =
  (typeof ACCOUNT_DELETION_STATUSES)[number];

export const ORDER_STATUSES = [
  'pending_payment',
  'payment_failed',
  'paid',
  'processing',
  'shipped',
  'delivered',
  'canceled',
  'expired',
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const PAYMENT_METHODS = ['card', 'pix', 'boleto'] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_STATUSES = [
  'pending',
  'succeeded',
  'failed',
  'canceled',
  'refunded',
] as const;

export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_PROVIDERS = ['simulated', 'mercadopago'] as const;

export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];

export const PAYMENT_REFUND_STATUSES = [
  'pending',
  'processing',
  'succeeded',
  'failed',
] as const;

export type PaymentRefundStatus = (typeof PAYMENT_REFUND_STATUSES)[number];

export const ORDER_MESSAGE_SENDERS = ['user', 'admin'] as const;

export type OrderMessageSender = (typeof ORDER_MESSAGE_SENDERS)[number];

export const RETURN_TRACKS = ['WITHDRAWAL', 'DEFECT'] as const;

export type ReturnTrack = (typeof RETURN_TRACKS)[number];

export const WITHDRAWAL_REASON_CODES = [
  'SIZE_TOO_SMALL_OR_LARGE',
  'WRONG_VARIANT_PICKED',
  'CHANGED_MIND',
  'NOT_AS_EXPECTED_STYLE',
  'OTHER_WITHDRAWAL',
] as const;

export const DEFECT_REASON_CODES = [
  'DAMAGED_ITEM',
  'WRONG_ITEM_SENT',
  'MISSING_PARTS',
  'OTHER_DEFECT',
] as const;

export const RETURN_REASON_CODES = [
  ...WITHDRAWAL_REASON_CODES,
  ...DEFECT_REASON_CODES,
] as const;

export type ReturnReasonCode = (typeof RETURN_REASON_CODES)[number];

export const RETURN_ACTIVE_STATUSES = [
  'pending_receipt',
  'refund_processing',
  'refund_failed',
] as const;

export const RETURN_STATUSES = [
  'pending_receipt',
  'refund_processing',
  'refunded',
  'refund_failed',
  'rejected',
  'expired',
] as const;

export type ReturnStatus = (typeof RETURN_STATUSES)[number];

export const RETURN_REJECTION_CODES = [
  'DEFECT_NOT_PROVEN',
  'INSPECTION_FAILED',
  'DEADLINE_EXPIRED',
  'OTHER',
] as const;

export type ReturnRejectionCode = (typeof RETURN_REJECTION_CODES)[number];

export function isProductCategory(value: unknown): value is ProductCategory {
  return PRODUCT_CATEGORIES.includes(value as ProductCategory);
}

export function isProductSize(value: unknown): value is ProductSize {
  return PRODUCT_SIZES.includes(value as ProductSize);
}

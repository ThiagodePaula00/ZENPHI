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

export const ORDER_MESSAGE_SENDERS = ['user', 'admin'] as const;

export type OrderMessageSender = (typeof ORDER_MESSAGE_SENDERS)[number];

export function isProductCategory(value: unknown): value is ProductCategory {
  return PRODUCT_CATEGORIES.includes(value as ProductCategory);
}

export function isProductSize(value: unknown): value is ProductSize {
  return PRODUCT_SIZES.includes(value as ProductSize);
}

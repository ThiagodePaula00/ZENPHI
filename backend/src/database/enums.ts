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

export function isProductCategory(value: unknown): value is ProductCategory {
  return PRODUCT_CATEGORIES.includes(value as ProductCategory);
}

export function isProductSize(value: unknown): value is ProductSize {
  return PRODUCT_SIZES.includes(value as ProductSize);
}

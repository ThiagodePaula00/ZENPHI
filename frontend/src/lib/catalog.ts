import type { ProductCategory, ProductSize } from "./api";

export const SIZE_ORDER: ProductSize[] = ["pp", "p", "m", "g", "gg", "u"];

const SIZE_LABELS: Record<ProductSize, string> = {
  pp: "PP",
  p: "P",
  m: "M",
  g: "G",
  gg: "GG",
  u: "Único",
};

const CATEGORY_LABELS: Record<ProductCategory, string> = {
  camisetas: "Camisetas",
  calcas: "Calças",
  casacos: "Casacos",
  shorts: "Shorts",
  acessorios: "Acessórios",
};

const CATEGORY_SLUGS: Record<ProductCategory, string> = {
  camisetas: "camisetas",
  calcas: "calcas",
  casacos: "casacos",
  shorts: "shorts",
  acessorios: "acessorios",
};

export function sizeLabel(size: ProductSize): string {
  return SIZE_LABELS[size];
}

export function variantLabel(size: ProductSize, colorName: string): string {
  return `Tamanho ${SIZE_LABELS[size]} · Cor ${colorName}`;
}

export function categoryLabel(category: ProductCategory): string {
  return CATEGORY_LABELS[category];
}

export function categoryHref(category: ProductCategory): string {
  return `/${CATEGORY_SLUGS[category]}`;
}

export function formatPrice(cents: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(cents / 100);
}

export function discountPercent(
  priceCents: number,
  compareAtPriceCents: number | null,
): number | null {
  if (!compareAtPriceCents || compareAtPriceCents <= priceCents) return null;

  return Math.round(
    ((compareAtPriceCents - priceCents) / compareAtPriceCents) * 100,
  );
}

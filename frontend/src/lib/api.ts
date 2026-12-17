import { cacheLife } from "next/cache";

export type ProductCategory =
  | "camisetas"
  | "calcas"
  | "casacos"
  | "shorts"
  | "acessorios";

export type ProductSize = "pp" | "p" | "m" | "g" | "gg" | "u";

export type ProductVariantSummary = {
  id: string;
  size: ProductSize;
  colorName: string;
  colorHex: string | null;
  stockQuantity: number;
};

export type ProductListItem = {
  id: string;
  slug: string;
  name: string;
  category: ProductCategory;
  priceCents: number;
  compareAtPriceCents: number | null;
  isFeatured: boolean;
  imageUrl: string | null;
  imageAlt: string;
  images: { url: string; alt: string; colorName?: string | null }[];
  sizes: ProductSize[];
  colors: { name: string; hex: string | null }[];
  hasStock: boolean;
  variants: ProductVariantSummary[];
};

export type ProductDetail = Omit<ProductListItem, "variants"> & {
  description: string;
  variants: (ProductVariantSummary & { sku: string })[];
};

export type CategorySummary = {
  value: ProductCategory;
  label: string;
  count: number;
};

export type ProductsResponse = {
  items: ProductListItem[];
  total: number;
  page: number;
  limit: number;
};

export type CatalogParams = {
  categoria?: ProductCategory;
  tamanho?: ProductSize;
  cor?: string;
  destaque?: boolean;
  promo?: boolean;
  ordenar?: "recentes" | "preco-asc" | "preco-desc";
  page?: number;
  limit?: number;
};

const API_URL =
  process.env.API_URL_INTERNAL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://localhost:3002";

async function request<T>(path: string): Promise<T | null> {
  try {
    const response = await fetch(`${API_URL}${path}`, {
      headers: { accept: "application/json" },
    });

    if (!response.ok) return null;

    return (await response.json()) as T;
  } catch {
    return null;
  }
}

export function toQueryString(params: CatalogParams): string {
  const search = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;

    search.set(key, String(value));
  }

  const query = search.toString();

  return query ? `?${query}` : "";
}

export async function getProducts(
  params: CatalogParams = {},
): Promise<ProductsResponse> {
  "use cache";
  cacheLife("minutes");

  const data = await request<ProductsResponse>(
    `/products${toQueryString(params)}`,
  );

  return data ?? { items: [], total: 0, page: 1, limit: params.limit ?? 24 };
}

export async function getProduct(slug: string): Promise<ProductDetail | null> {
  "use cache";
  cacheLife("minutes");

  return request<ProductDetail>(`/products/${encodeURIComponent(slug)}`);
}

export async function getCategories(): Promise<CategorySummary[]> {
  "use cache";
  cacheLife("minutes");

  const data = await request<CategorySummary[]>("/categories");

  return data ?? [];
}

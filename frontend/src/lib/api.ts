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

export type SearchResponse = ProductsResponse & {
  color: string | null;
};

export type SearchParams = {
  q: string;
  categoria?: ProductCategory;
  tamanho?: ProductSize;
  promo?: boolean;
  destaque?: boolean;
  ordenar?: "recentes" | "preco-asc" | "preco-desc";
  page?: number;
  limit?: number;
};

export type HomeHeroSlide = {
  id: string;
  imageUrl: string;
  title: string;
  alt: string;
};

export type HomeBanner = {
  id: string;
  desktopUrl: string;
  mobileUrl: string | null;
  alt: string;
};

export type HomeShowcaseItem = {
  id: string;
  productId: string;
  slug: string;
  name: string;
  imageUrl: string;
  linkUrl: string;
  hasStock: boolean;
  variantId: string | null;
};

export type HomeFavoriteItem = {
  id: string;
  productId: string;
  slug: string;
  name: string;
  imageUrl: string | null;
  imageAlt: string;
};

export type HomeContent = {
  hero: { slides: HomeHeroSlide[] };
  banners: HomeBanner[];
  showcase: HomeShowcaseItem[];
  favorites: HomeFavoriteItem[];
  usingDefault: {
    hero: boolean;
    banners: boolean;
    showcase: boolean;
    favorites: boolean;
  };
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
      cache: "no-store",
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

export function publicUploadUrl(url: string): string {
  return url.startsWith("/uploads/") ? `/api/uploads/${url.slice(9)}` : url;
}

function withPublicImages(product: ProductDetail): ProductDetail;
function withPublicImages(product: ProductListItem): ProductListItem;
function withPublicImages(product: ProductListItem | ProductDetail) {
  return {
    ...product,
    imageUrl: product.imageUrl ? publicUploadUrl(product.imageUrl) : null,
    images: product.images.map((image) => ({
      ...image,
      url: publicUploadUrl(image.url),
    })),
  };
}

export async function getProducts(
  params: CatalogParams = {},
): Promise<ProductsResponse> {
  const data = await request<ProductsResponse>(
    `/products${toQueryString(params)}`,
  );

  if (!data) return { items: [], total: 0, page: 1, limit: params.limit ?? 24 };

  return { ...data, items: data.items.map(withPublicImages) };
}

export async function getSearch(
  params: SearchParams,
): Promise<SearchResponse | null> {
  const search = new URLSearchParams();

  search.set("q", params.q);

  for (const [key, value] of Object.entries(params)) {
    if (key === "q" || value === undefined || value === null || value === "") {
      continue;
    }

    search.set(key, String(value));
  }

  const data = await request<SearchResponse>(
    `/products/search?${search.toString()}`,
  );

  if (!data) return null;

  return { ...data, items: data.items.map(withPublicImages) };
}

export async function getProduct(slug: string): Promise<ProductDetail | null> {
  const product = await request<ProductDetail>(
    `/products/${encodeURIComponent(slug)}`,
  );

  return product ? withPublicImages(product) : null;
}

function withPublicHomeImages(home: HomeContent): HomeContent {
  return {
    ...home,
    hero: {
      slides: home.hero.slides.map((slide) => ({
        ...slide,
        imageUrl: publicUploadUrl(slide.imageUrl),
      })),
    },
    banners: home.banners.map((banner) => ({
      ...banner,
      desktopUrl: publicUploadUrl(banner.desktopUrl),
      mobileUrl: banner.mobileUrl
        ? publicUploadUrl(banner.mobileUrl)
        : null,
    })),
    showcase: home.showcase.map((item) => ({
      ...item,
      imageUrl: publicUploadUrl(item.imageUrl),
    })),
    favorites: home.favorites.map((item) => ({
      ...item,
      imageUrl: item.imageUrl ? publicUploadUrl(item.imageUrl) : null,
    })),
  };
}

export async function getHomeContent(): Promise<HomeContent> {
  const data = await request<HomeContent>("/home");

  if (!data) {
    return {
      hero: { slides: [] },
      banners: [],
      showcase: [],
      favorites: [],
      usingDefault: {
        hero: true,
        banners: true,
        showcase: true,
        favorites: true,
      },
    };
  }

  return withPublicHomeImages(data);
}

export async function getCategories(): Promise<CategorySummary[]> {
  const data = await request<CategorySummary[]>("/categories");

  return data ?? [];
}

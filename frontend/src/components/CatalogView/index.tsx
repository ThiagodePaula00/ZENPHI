import Link from "next/link";

import {
  getCategories,
  getProducts,
  type CatalogParams,
  type ProductCategory,
  type ProductSize,
} from "../../lib/api";
import { SIZE_ORDER } from "../../lib/catalog";
import CatalogFilters, { type CatalogFilterValues } from "../CatalogFilters";
import { Container } from "../Container";
import EmptyState from "../EmptyState";
import Footer from "../Footer";
import Header from "../Header";
import ProductGrid from "../ProductGrid";

type CatalogViewProps = {
  title: string;
  caption: string;
  searchParams: Record<string, string | undefined>;
  promoOnly?: boolean;
};

const CATEGORY_VALUES: ProductCategory[] = [
  "camisetas",
  "calcas",
  "casacos",
  "shorts",
  "acessorios",
];

const ORDER_VALUES = ["recentes", "preco-asc", "preco-desc"] as const;

function isCategory(value?: string): value is ProductCategory {
  return CATEGORY_VALUES.includes(value as ProductCategory);
}

function isSize(value?: string): value is ProductSize {
  return SIZE_ORDER.includes(value as ProductSize);
}

function isOrder(
  value?: string,
): value is (typeof ORDER_VALUES)[number] {
  return ORDER_VALUES.includes(value as (typeof ORDER_VALUES)[number]);
}

function pageHref(base: string, values: CatalogFilterValues, page: number) {
  const search = new URLSearchParams();

  for (const [key, value] of Object.entries(values)) {
    if (value) search.set(key, value);
  }

  if (page > 1) search.set("page", String(page));

  const query = search.toString();

  return query ? `${base}?${query}` : base;
}

export default async function CatalogView({
  title,
  caption,
  searchParams,
  promoOnly,
}: CatalogViewProps) {
  const category = isCategory(searchParams.categoria)
    ? searchParams.categoria
    : undefined;
  const size = isSize(searchParams.tamanho) ? searchParams.tamanho : undefined;
  const order = isOrder(searchParams.ordenar)
    ? searchParams.ordenar
    : "recentes";
  const promo = promoOnly ? true : searchParams.promo === "true";
  const featured = searchParams.destaque === "true";
  const page = Number(searchParams.page ?? 1);
  const currentPage = Number.isFinite(page) && page > 0 ? Math.floor(page) : 1;

  const params: CatalogParams = {
    categoria: category,
    tamanho: size,
    destaque: featured || undefined,
    promo: promo || undefined,
    ordenar: order,
    page: currentPage,
    limit: 24,
  };

  const [data, categories] = await Promise.all([
    getProducts(params),
    getCategories(),
  ]);

  const values: CatalogFilterValues = {
    categoria: category,
    tamanho: size,
    promo: promoOnly ? undefined : searchParams.promo,
    destaque: searchParams.destaque,
    ordenar: order === "recentes" ? undefined : order,
  };

  const base = promoOnly ? "/ofertas" : "/produtos";
  const totalPages = Math.max(1, Math.ceil(data.total / data.limit));

  return (
    <>
      <Header />
      <main className="pb-24 pt-4">
        <Container>
          <header className="flex flex-col gap-3 border-b border-border pb-6">
            <p className="text-[0.58rem] uppercase tracking-[0.22em] text-foreground-muted">
              {caption}
            </p>
            <div className="flex flex-wrap items-baseline justify-between gap-4">
              <h1 className="text-[clamp(1.6rem,3.4vw,2.6rem)] font-bold uppercase leading-tight tracking-[0.08em]">
                {title}
              </h1>
              <p className="text-[0.62rem] uppercase tracking-[0.16em] text-foreground-muted">
                {data.total} {data.total === 1 ? "produto" : "produtos"}
              </p>
            </div>
          </header>

          <CatalogFilters
            categories={categories}
            basePath={base}
            values={promoOnly ? { ...values, promo: undefined } : values}
          />

          <section className="pt-10" aria-label="Produtos">
            {data.items.length > 0 ? (
              <ProductGrid products={data.items} />
            ) : (
              <div className="space-y-6">
                <EmptyState>Nenhum produto encontrado com esses filtros.</EmptyState>
                <p className="text-center">
                  <Link
                    data-press-feedback
                    className="inline-flex min-h-10 items-center rounded-sm border border-foreground px-4 text-[0.62rem] uppercase tracking-[0.16em] no-underline transition-colors hover:bg-foreground hover:text-background"
                    href={base}
                  >
                    Limpar filtros
                  </Link>
                </p>
              </div>
            )}
          </section>

          {totalPages > 1 ? (
            <nav
              className="mt-16 flex items-center justify-center gap-3 text-[0.62rem] uppercase tracking-[0.16em]"
              aria-label="Paginação"
            >
              {currentPage > 1 ? (
                <Link
                  data-press-feedback
                  className="inline-flex min-h-10 items-center rounded-sm border border-border px-4 no-underline"
                  href={pageHref(base, values, currentPage - 1)}
                  rel="prev"
                >
                  Anterior
                </Link>
              ) : null}

              <span className="text-foreground-muted">
                Página {currentPage} de {totalPages}
              </span>

              {currentPage < totalPages ? (
                <Link
                  data-press-feedback
                  className="inline-flex min-h-10 items-center rounded-sm border border-border px-4 no-underline"
                  href={pageHref(base, values, currentPage + 1)}
                  rel="next"
                >
                  Próxima
                </Link>
              ) : null}
            </nav>
          ) : null}
        </Container>
      </main>
      <Footer />
    </>
  );
}

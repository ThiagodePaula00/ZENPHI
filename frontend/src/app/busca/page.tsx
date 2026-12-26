import type { Metadata } from "next";
import Link from "next/link";

import CatalogFilters, {
  type CatalogFilterValues,
} from "../../components/CatalogFilters";
import { Container } from "../../components/Container";
import EmptyState from "../../components/EmptyState";
import Footer from "../../components/Footer";
import Header from "../../components/Header";
import ProductGrid from "../../components/ProductGrid";
import {
  getCategories,
  getSearch,
  type ProductCategory,
  type ProductSize,
} from "../../lib/api";
import { SIZE_ORDER } from "../../lib/catalog";

export const metadata: Metadata = {
  title: "Busca",
};

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export const instant = false;

function firstValue(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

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

function pageHref(values: CatalogFilterValues, page: number) {
  const search = new URLSearchParams();

  for (const [key, value] of Object.entries(values)) {
    if (value) search.set(key, value);
  }

  if (page > 1) search.set("page", String(page));

  return `/busca?${search.toString()}`;
}

export default async function SearchPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const query = firstValue(params.q).trim().slice(0, 80);
  const rawPage = Number(firstValue(params.page) || 1);
  const currentPage =
    Number.isFinite(rawPage) && rawPage > 0 ? Math.floor(rawPage) : 1;
  const rawCategory = firstValue(params.categoria);
  const category = isCategory(rawCategory) ? rawCategory : undefined;
  const rawSize = firstValue(params.tamanho);
  const size = isSize(rawSize) ? rawSize : undefined;
  const promo = firstValue(params.promo) === "true";
  const featured = firstValue(params.destaque) === "true";
  const rawOrder = firstValue(params.ordenar);
  const order = isOrder(rawOrder) ? rawOrder : "recentes";
  const hasFilters = Boolean(category || size || promo || featured);
  const values: CatalogFilterValues = {
    q: query || undefined,
    categoria: category,
    tamanho: size,
    promo: promo ? "true" : undefined,
    destaque: featured ? "true" : undefined,
    ordenar: order === "recentes" ? undefined : order,
  };

  const [data, categories] = await Promise.all([
    query
      ? getSearch({
          q: query,
          categoria: category,
          tamanho: size,
          promo: promo || undefined,
          destaque: featured || undefined,
          ordenar: order,
          page: currentPage,
          limit: 24,
        })
      : Promise.resolve(null),
    query ? getCategories() : Promise.resolve([]),
  ]);
  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const limit = data?.limit ?? 24;
  const color = data?.color ?? null;
  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <>
      <Header />
      <main className="pb-24 pt-4">
        <Container>
          <header className="flex flex-col gap-3 border-b border-border pb-6">
            <p className="text-[0.58rem] uppercase tracking-[0.22em] text-foreground-muted">
              Busca
            </p>
            <div className="flex flex-wrap items-baseline justify-between gap-4">
              <h1 className="text-[clamp(1.3rem,3vw,2.2rem)] font-bold uppercase leading-tight tracking-[0.06em]">
                {query ? `Resultados para “${query}”` : "Buscar produtos"}
              </h1>
              {query ? (
                <p className="text-[0.62rem] uppercase tracking-[0.16em] text-foreground-muted">
                  {total} {total === 1 ? "produto" : "produtos"}
                </p>
              ) : null}
            </div>
            {color ? (
              <p className="inline-flex w-fit items-center rounded-full border border-border px-3 py-1 text-[0.6rem] uppercase tracking-[0.14em] text-foreground-muted">
                Cor: {color}
              </p>
            ) : null}
          </header>

          {query ? (
            <CatalogFilters
              categories={categories}
              values={values}
              basePath="/busca"
            />
          ) : null}

          <section className="pt-10" aria-label="Resultados da busca">
            {!query ? (
              <EmptyState>Digite o nome de um produto na barra de busca.</EmptyState>
            ) : items.length > 0 ? (
              <ProductGrid products={items} />
            ) : (
              <div className="space-y-6">
                <EmptyState>
                  {hasFilters
                    ? "Nenhum produto encontrado para essa busca com esses filtros."
                    : "Nenhum produto encontrado para essa busca."}
                </EmptyState>
                <p className="flex flex-wrap items-center justify-center gap-3">
                  {hasFilters ? (
                    <Link
                      data-press-feedback
                      className="inline-flex min-h-10 items-center rounded-sm border border-foreground px-4 text-[0.62rem] uppercase tracking-[0.16em] no-underline transition-colors hover:bg-foreground hover:text-background"
                      href={`/busca?${new URLSearchParams({ q: query }).toString()}`}
                    >
                      Limpar filtros
                    </Link>
                  ) : null}
                  <Link
                    data-press-feedback
                    className="inline-flex min-h-10 items-center rounded-sm border border-foreground px-4 text-[0.62rem] uppercase tracking-[0.16em] no-underline transition-colors hover:bg-foreground hover:text-background"
                    href="/produtos"
                  >
                    Ver todos os produtos
                  </Link>
                </p>
              </div>
            )}
          </section>

          {query && totalPages > 1 ? (
            <nav
              className="mt-16 flex items-center justify-center gap-3 text-[0.62rem] uppercase tracking-[0.16em]"
              aria-label="Paginação"
            >
              {currentPage > 1 ? (
                <Link
                  data-press-feedback
                  className="inline-flex min-h-10 items-center rounded-sm border border-border px-4 no-underline"
                  href={pageHref(values, currentPage - 1)}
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
                  href={pageHref(values, currentPage + 1)}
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

import { IconFilter } from "@tabler/icons-react";
import Link from "next/link";

import { getProducts, type ProductCategory } from "../../lib/api";
import { Container } from "../Container";
import EmptyState from "../EmptyState";
import Footer from "../Footer";
import Header from "../Header";
import ProductGrid from "../ProductGrid";

type CategoryPageProps = {
  title: string;
  category: ProductCategory;
};

export default async function CategoryPage({
  title,
  category,
}: CategoryPageProps) {
  const { items, total } = await getProducts({
    categoria: category,
    limit: 24,
  });

  return (
    <>
      <Header />
      <main className="pb-24 pt-4">
        <Container>
          <section
            className="mx-auto mb-16 flex w-full max-w-2xl flex-col items-center"
            aria-label={`Destaque de ${title}`}
          >
            <div
              className="h-28 w-[min(100%,30rem)] rounded-md bg-hero-block sm:h-32"
              aria-hidden="true"
            />
            <div className="-mt-12 flex min-h-20 w-[min(82%,24rem)] items-center justify-center rounded-md border-2 border-foreground bg-background px-5 text-center text-[clamp(1.25rem,4vw,2rem)] font-bold uppercase tracking-[0.12em] sm:-mt-14 sm:min-h-24">
              {title}
            </div>
          </section>

          <section aria-labelledby="category-title" className="space-y-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="space-y-2">
                <h1
                  id="category-title"
                  className="text-[clamp(1.5rem,3vw,2.25rem)] font-bold uppercase leading-tight tracking-[0.12em]"
                >
                  {title}
                </h1>
                <p className="text-[0.62rem] uppercase tracking-[0.16em] text-foreground-muted">
                  {total} {total === 1 ? "produto" : "produtos"}
                </p>
              </div>

              <Link
                data-press-feedback
                className="inline-flex min-h-9 items-center gap-2 rounded-sm border border-foreground px-2.5 text-xs uppercase tracking-wide no-underline transition-colors hover:bg-foreground hover:text-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
                href={`/produtos?categoria=${category}`}
                aria-label={`Filtrar ${title.toLocaleLowerCase("pt-BR")}`}
              >
                <IconFilter size={18} stroke={1.5} aria-hidden="true" />
                <span>Filtrar</span>
              </Link>
            </div>

            {items.length > 0 ? (
              <ProductGrid products={items} />
            ) : (
              <EmptyState>
                {`Nenhum produto em ${title.toLocaleLowerCase("pt-BR")} por enquanto.`}
              </EmptyState>
            )}
          </section>
        </Container>
      </main>
      <Footer />
    </>
  );
}

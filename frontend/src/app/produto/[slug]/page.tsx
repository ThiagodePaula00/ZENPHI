import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Container } from "../../../components/Container";
import Footer from "../../../components/Footer";
import Header from "../../../components/Header";
import { ProductColorProvider } from "../../../components/ProductColor";
import ProductGallery from "../../../components/ProductGallery";
import ProductGrid from "../../../components/ProductGrid";
import ProductReviews from "../../../components/ProductReviews";
import ProductPurchase from "../../../components/ProductPurchase";
import RecentlyViewed from "../../../components/RecentlyViewed";
import RecentlyViewedTracker from "../../../components/RecentlyViewedTracker";
import { getProduct, getProducts } from "../../../lib/api";
import {
  categoryHref,
  categoryLabel,
  discountPercent,
  formatPrice,
} from "../../../lib/catalog";

type PageProps = {
  params: Promise<{ slug: string }>;
};

export const instant = false;

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProduct(slug);

  if (!product) {
    return { title: "Produto não encontrado" };
  }

  return {
    title: product.name,
    description: product.description,
  };
}

export default async function ProductPage({ params }: PageProps) {
  const { slug } = await params;
  const product = await getProduct(slug);

  if (!product) {
    notFound();
  }

  const discount = discountPercent(
    product.priceCents,
    product.compareAtPriceCents,
  );
  const { items: sameCategory } = await getProducts({
    categoria: product.category,
    limit: 8,
  });
  const related = sameCategory
    .filter((item) => item.slug !== product.slug)
    .slice(0, 4);
  const initialColorName =
    product.variants.find((variant) => variant.stockQuantity > 0)?.colorName ??
    product.variants[0]?.colorName ??
    null;

  return (
    <>
      <Header />
      <main className="pb-32 pt-4 lg:pb-20">
        <Container>
          <nav
            className="mx-auto mb-8 flex w-full max-w-272 flex-wrap items-center gap-2 text-[0.58rem] uppercase tracking-[0.16em] text-foreground-muted"
            aria-label="Trilha de navegação"
          >
            <Link className="no-underline hover:text-foreground" href="/">
              Início
            </Link>
            <span aria-hidden="true">/</span>
            <Link
              className="no-underline hover:text-foreground"
              href={categoryHref(product.category)}
            >
              {categoryLabel(product.category)}
            </Link>
            <span aria-hidden="true">/</span>
            <span className="text-foreground">{product.name}</span>
          </nav>

          <ProductColorProvider
            key={product.slug}
            initialColorName={initialColorName}
            variants={product.variants}
          >
            <div className="mx-auto grid max-w-272 gap-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] lg:gap-16">
              <ProductGallery name={product.name} images={product.images} />

              <div className="lg:sticky lg:top-32 lg:self-start">
                <p className="text-[0.58rem] uppercase tracking-[0.22em] text-foreground-muted">
                  {categoryLabel(product.category)}
                </p>

                <h1 className="mt-3 text-[clamp(1.6rem,3.2vw,2.6rem)] leading-[1.1] tracking-[-0.01em]">
                  {product.name}
                </h1>

                <div className="mt-5 flex flex-wrap items-baseline gap-x-3 gap-y-2">
                  <p className="text-[clamp(1.05rem,2vw,1.4rem)]">
                    {formatPrice(product.priceCents)}
                  </p>
                  {product.compareAtPriceCents ? (
                    <p className="text-sm text-foreground-muted line-through">
                      {formatPrice(product.compareAtPriceCents)}
                    </p>
                  ) : null}
                  {discount ? (
                    <span className="text-sm font-medium whitespace-nowrap">
                      {discount}% off
                    </span>
                  ) : null}
                </div>

                <ProductPurchase key={product.slug} productId={product.id} variants={product.variants} />

                <div className="mt-8 border-y border-border">
                  <details className="group border-b border-border py-3">
                    <summary className="flex cursor-pointer list-none items-center justify-between text-[0.62rem] uppercase tracking-[0.16em]">
                      Descrição
                      <span
                        className="text-base leading-none transition-transform group-open:rotate-45"
                        aria-hidden="true"
                      >
                        +
                      </span>
                    </summary>
                    <p className="mt-2 text-sm leading-relaxed text-foreground-muted">
                      {product.description}
                    </p>
                  </details>

                  <details className="group py-3">
                    <summary className="flex cursor-pointer list-none items-center justify-between text-[0.62rem] uppercase tracking-[0.16em]">
                      Envio e trocas
                      <span
                        className="text-base leading-none transition-transform group-open:rotate-45"
                        aria-hidden="true"
                      >
                        +
                      </span>
                    </summary>
                    <p className="mt-2 text-sm leading-relaxed text-foreground-muted">
                      Enviamos para todo o Brasil. Trocas em até 30 dias, com a
                      peça sem uso e com a etiqueta.
                    </p>
                  </details>
                </div>
              </div>
            </div>
          </ProductColorProvider>

          <RecentlyViewedTracker slug={product.slug} />
          <RecentlyViewed key={product.slug} exclude={product.slug} />

          {related.length > 0 ? (
            <section
              className="mx-auto mt-24 w-full max-w-272"
              aria-labelledby="produtos-relacionados-title"
            >
              <div className="mb-8 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 border-b border-border pb-4">
                <h2
                  id="produtos-relacionados-title"
                  className="text-[clamp(1rem,1.6vw,1.4rem)] font-bold uppercase leading-tight tracking-[0.12em]"
                >
                  Produtos relacionados
                </h2>
                <Link
                  className="shrink-0 text-[0.62rem] uppercase underline underline-offset-4 transition-opacity hover:opacity-60"
                  href={categoryHref(product.category)}
                >
                  Ver tudo
                </Link>
              </div>

              <ProductGrid products={related} layout="home" />
            </section>
          ) : null}

          <ProductReviews key={product.slug} slug={product.slug} />
        </Container>
      </main>
      <Footer />
    </>
  );
}

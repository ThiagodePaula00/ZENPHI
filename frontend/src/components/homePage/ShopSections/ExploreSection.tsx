"use client";

import { useState } from "react";

import type { ProductCategory, ProductListItem } from "../../../lib/api";
import { categoryLabel } from "../../../lib/catalog";
import EmptyState from "../../EmptyState";
import ProductGrid from "../../ProductGrid";
import SectionHeading from "./SectionHeading";

const CATEGORIES: ProductCategory[] = [
  "camisetas",
  "casacos",
  "calcas",
  "shorts",
  "acessorios",
];

type ExploreSectionProps = {
  products: ProductListItem[];
};

export default function ExploreSection({ products }: ExploreSectionProps) {
  const [active, setActive] = useState<ProductCategory>("camisetas");

  const filtered = products.filter((product) => product.category === active);

  return (
    <section
      id="explore"
      className="space-y-7 py-10 md:space-y-9 md:py-12"
      aria-labelledby="explore-title"
    >
      <SectionHeading
        title="Principais items"
        titleId="explore-title"
        href="/produtos"
      />

      <nav aria-label="Categorias para explorar">
        <ul className="flex flex-wrap items-center gap-2">
          {CATEGORIES.map((category) => {
            const isActive = category === active;

            return (
              <li key={category}>
                <button
                  className={`inline-flex min-h-9 cursor-pointer items-center border px-3 rounded-md text-xs uppercase tracking-wide transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${
                    isActive
                      ? "border-foreground bg-foreground text-background"
                      : "border-border hover:bg-foreground hover:text-background"
                  }`}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setActive(category)}
                >
                  {categoryLabel(category)}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      {filtered.length > 0 ? (
        <div key={active} className="filter-fade-in">
          <ProductGrid products={filtered} layout="home" />
        </div>
      ) : (
        <EmptyState>
          {`Nenhum produto em ${categoryLabel(active).toLocaleLowerCase("pt-BR")} por enquanto.`}
        </EmptyState>
      )}
    </section>
  );
}

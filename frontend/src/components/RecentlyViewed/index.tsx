"use client";

import { useEffect, useState } from "react";

import type { ProductListItem } from "../../lib/api";
import { apiFetch } from "../../lib/auth";
import ProductGrid from "../ProductGrid";

const SKELETON_ITEMS = [0, 1, 2, 3];

/** Personal "recently viewed" section. Hidden when empty or unavailable. */
export default function RecentlyViewed({ exclude }: { exclude: string }) {
  const [items, setItems] = useState<ProductListItem[] | null>(null);

  useEffect(() => {
    let cancelled = false;

    void apiFetch<ProductListItem[]>(
      `/products/recently-viewed?exclude=${encodeURIComponent(exclude)}&limit=8`,
    )
      .then((result) => {
        if (!cancelled) {
          setItems(Array.isArray(result) ? result : []);
        }
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      });

    return () => {
      cancelled = true;
    };
  }, [exclude]);

  if (items !== null && items.length === 0) return null;

  return (
    <section
      className="mx-auto mt-24 w-full max-w-272"
      aria-labelledby="vistos-recentemente-title"
      aria-busy={items === null}
    >
      <div className="mb-8 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 border-b border-border pb-4">
        <h2
          id="vistos-recentemente-title"
          className="text-[clamp(1rem,1.6vw,1.4rem)] font-bold uppercase leading-tight tracking-[0.12em]"
        >
          Vistos recentemente
        </h2>
      </div>

      {items === null ? (
        <div
          className="grid grid-cols-2 gap-x-4 gap-y-12 sm:grid-cols-4 sm:gap-x-6"
          aria-hidden="true"
        >
          {SKELETON_ITEMS.map((item) => (
            <div
              key={item}
              className="aspect-4/5 w-full animate-pulse rounded-xl bg-foreground/5"
            />
          ))}
        </div>
      ) : (
        <ProductGrid products={items} layout="home" />
      )}
    </section>
  );
}

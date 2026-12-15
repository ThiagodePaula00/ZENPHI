"use client";

import { useEffect, useRef, useState } from "react";

import type { ProductSize } from "../../lib/api";
import { addToBag } from "../../lib/bag";
import { SIZE_ORDER, sizeLabel } from "../../lib/catalog";
import { useProductColor } from "../ProductColor";

type Variant = {
  id: string;
  size: ProductSize;
  colorName: string;
  colorHex: string | null;
  stockQuantity: number;
};

type ProductPurchaseProps = {
  variants: Variant[];
};

function firstAvailable(variants: Variant[]): Variant | null {
  return variants.find((variant) => variant.stockQuantity > 0) ?? variants[0] ?? null;
}

export default function ProductPurchase({ variants }: ProductPurchaseProps) {
  const initial = firstAvailable(variants);
  const [size, setSize] = useState<ProductSize | null>(initial?.size ?? null);
  const sharedColor = useProductColor();
  const [localColorName, setLocalColorName] = useState<string | null>(
    initial?.colorName ?? null,
  );
  // The selected color also updates the gallery when both controls share context.
  const colorName = sharedColor ? sharedColor.colorName : localColorName;
  const [added, setAdded] = useState(false);

  function setColorName(next: string | null) {
    setLocalColorName(next);
    sharedColor?.setColorName(next);
  }
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const sizes = SIZE_ORDER.filter((item) =>
    variants.some((variant) => variant.size === item),
  );

  const colors = variants.filter((variant) => variant.size === size);

  const selected =
    variants.find(
      (variant) =>
        variant.size === size &&
        variant.colorName === colorName &&
        variant.stockQuantity > 0,
    ) ?? null;

  const stock = selected?.stockQuantity ?? 0;
  const available = selected !== null;

  const stockLabel = !available
    ? "Esgotado neste tamanho"
    : stock <= 3
      ? `Últimas ${stock} unidades`
      : "Em estoque";

  function selectSize(next: ProductSize) {
    setSize(next);
    setAdded(false);

    const forSize = variants.filter((variant) => variant.size === next);
    const current = forSize.find(
      (variant) => variant.colorName === colorName && variant.stockQuantity > 0,
    );
    const fallback = firstAvailable(forSize);

    setColorName(current?.colorName ?? fallback?.colorName ?? null);
  }

  function add() {
    if (!available) return;

    addToBag();
    setAdded(true);

    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setAdded(false), 1800);
  }

  const buttonLabel = !available
    ? "Indisponível"
    : added
      ? "Adicionado ✓"
      : "Adicionar ao carrinho";

  return (
    <div className="mt-8">
      <div>
        <div className="flex items-baseline justify-between">
          <span className="text-[0.58rem] uppercase tracking-[0.2em] text-foreground-muted">
            Tamanho
          </span>
          <span className="text-[0.62rem] uppercase tracking-[0.14em]">
            {size ? sizeLabel(size) : "—"}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {sizes.map((item) => {
            const inStock = variants.some(
              (variant) =>
                variant.size === item && variant.stockQuantity > 0,
            );
            const isActive = item === size;

            return (
              <button
                key={item}
                className={`grid min-h-11 min-w-11 cursor-pointer place-items-center rounded-sm border px-2 text-[0.65rem] uppercase tracking-widest whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${
                  isActive
                    ? "border-foreground bg-foreground text-background"
                    : "border-border"
                } ${inStock ? "" : "cursor-not-allowed line-through opacity-40"}`}
                type="button"
                aria-pressed={isActive}
                aria-disabled={!inStock}
                onClick={() => selectSize(item)}
              >
                {sizeLabel(item)}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-6">
        <span className="text-[0.58rem] uppercase tracking-[0.2em] text-foreground-muted">
          Cor
        </span>

        <div className="mt-3 flex flex-wrap gap-3">
          {colors.map((variant) => {
            const isActive = variant.colorName === colorName;
            const inStock = variant.stockQuantity > 0;

            return (
              <button
                key={variant.id}
                className={`flex cursor-pointer items-center gap-2 rounded-sm border px-2.5 py-1.5 text-[0.62rem] uppercase tracking-[0.12em] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${
                  isActive ? "border-foreground" : "border-border"
                } ${inStock ? "" : "line-through opacity-40"}`}
                type="button"
                aria-pressed={isActive}
                aria-disabled={!inStock}
                aria-label={`Cor ${variant.colorName}`}
                onClick={() => {
                  setColorName(variant.colorName);
                  setAdded(false);
                }}
              >
                <span
                  className="size-3.5 rounded-full border border-border"
                  style={{ backgroundColor: variant.colorHex ?? "transparent" }}
                  aria-hidden="true"
                />
                {variant.colorName}
              </button>
            );
          })}
        </div>
      </div>

      <p className="mt-6 text-[0.62rem] uppercase tracking-[0.14em] text-foreground-muted">
        {stockLabel}
      </p>

      <button
        className="mt-4 flex min-h-11 w-full cursor-pointer items-center justify-center rounded-full border border-foreground bg-foreground px-5 text-[0.64rem] uppercase tracking-[0.2em] text-background transition-opacity duration-200 hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-30"
        type="button"
        disabled={!available}
        onClick={add}
      >
        {buttonLabel}
      </button>

      <button
        className="mt-3 flex min-h-11 w-full cursor-pointer items-center justify-center rounded-full border border-foreground bg-background px-5 text-[0.64rem] uppercase tracking-[0.2em] text-foreground transition-opacity duration-200 hover:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-30"
        type="button"
        disabled={!available}
      >
        Comprar agora
      </button>

    </div>
  );
}

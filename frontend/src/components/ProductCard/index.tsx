"use client"

import {
  IconChevronLeft,
  IconChevronRight,
  IconHeart,
} from "@tabler/icons-react";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";

import type { ProductListItem } from "../../lib/api";
import { discountPercent, formatPrice } from "../../lib/catalog";

type ProductCardProps = {
  product: ProductListItem;
  priority?: boolean;
};

type GalleryImage = ProductListItem["images"][number];

function sameColor(a: string, b: string): boolean {
  return (
    a.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR") ===
    b.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR")
  );
}

export default function ProductCard({ product, priority }: ProductCardProps) {
  const discount = discountPercent(product.priceCents, product.compareAtPriceCents);
  // Images for each color are grouped in API order. The card starts with the
  // first color, and the swatches below the name switch to the selected color.
  const colorGroups: { name: string; hex: string | null; images: GalleryImage[] }[] =
    [];

  for (const image of product.images) {
    if (!image.colorName) continue;

    const group = colorGroups.find((color) => sameColor(color.name, image.colorName as string));

    if (group) {
      group.images.push(image);
    } else {
      colorGroups.push({
        name: image.colorName,
        hex:
          product.colors.find((color) => sameColor(color.name, image.colorName as string))
            ?.hex ?? null,
        images: [image],
      });
    }
  }
  const [pickedColor, setPickedColor] = useState<string | null>(null);
  const group =
    colorGroups.find((color) => color.name === pickedColor) ?? colorGroups[0];
  const images =
    group?.images.length
      ? group.images
      : product.images.length > 0
        ? product.images
        : product.imageUrl
          ? [{ url: product.imageUrl, alt: product.imageAlt }]
          : [];
  const multiple = images.length > 1;

  const [active, setActive] = useState(0);
  const [liked, setLiked] = useState(false);
  // The grid downloads only the cover and the second photo. Other photos load
  // the first time the user navigates to them.
  const [loaded, setLoaded] = useState<number[]>([0, 1]);

  function pickColor(name: string) {
    setPickedColor(name);
    setActive(0);
    setLoaded([0, 1]);
  }

  function show(index: number) {
    setActive(index);
    setLoaded((current) =>
      current.includes(index) ? current : [...current, index],
    );
  }

  function step(direction: number) {
    show((active + direction + images.length) % images.length);
  }

  return (
    <div className="group" data-no-reveal>
      <div
        className="relative aspect-4/5 w-full overflow-hidden rounded-md bg-foreground/5"
        onPointerEnter={() => {
          if (multiple) setActive(1);
        }}
        onPointerLeave={() => {
          setActive(0);
        }}
      >
        {images.map((image, index) =>
          loaded.includes(index) ? (
            <Image
              key={image.url}
              className={`object-contain transition-opacity duration-500 ease-out ${
                index === active ? "opacity-100" : "opacity-0"
              }`}
              src={image.url}
              alt={image.alt || product.name}
              fill
              priority={priority && index === 0}
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, (max-width: 1280px) 33vw, 25vw"
            />
          ) : null,
        )}

        <Link
          className="absolute inset-0 z-10 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-foreground"
          href={`/produto/${product.slug}`}
          aria-label={`Ver ${product.name}`}
        />

        <button
          className="absolute top-1.5 right-1.5 z-20 grid size-9 cursor-pointer place-items-center rounded-full border border-border bg-background/90 text-foreground backdrop-blur-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          type="button"
          aria-label={
            liked
              ? `Remover ${product.name} dos favoritos`
              : `Salvar ${product.name} nos favoritos`
          }
          aria-pressed={liked}
          onClick={() => setLiked((current) => !current)}
        >
          <IconHeart
            data-interaction-heart
            className="size-4"
            stroke={1.5}
            fill={liked ? "currentColor" : "none"}
            aria-hidden="true"
          />
        </button>

        {multiple ? (
          <>
            <button
              className="absolute top-1/2 left-2 z-20 grid size-9 -translate-y-1/2 cursor-pointer place-items-center rounded-full border border-border bg-background/90 text-foreground opacity-0 backdrop-blur-sm transition-opacity duration-200 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground group-hover:opacity-100"
              type="button"
              aria-label="Imagem anterior"
              onClick={() => step(-1)}
            >
              <IconChevronLeft data-navigation-arrow="backward" className="size-4" stroke={1.5} aria-hidden="true" />
            </button>

            <button
              className="absolute top-1/2 right-2 z-20 grid size-9 -translate-y-1/2 cursor-pointer place-items-center rounded-full border border-border bg-background/90 text-foreground opacity-0 backdrop-blur-sm transition-opacity duration-200 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground group-hover:opacity-100"
              type="button"
              aria-label="Próxima imagem"
              onClick={() => step(1)}
            >
              <IconChevronRight data-navigation-arrow="forward" className="size-4" stroke={1.5} aria-hidden="true" />
            </button>

            <div className="absolute bottom-0 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-t-full bg-background/80 px-2 pt-1 pb-0.5 backdrop-blur-sm transition-opacity duration-200 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100">
              {images.map((image, index) => (
                <button
                  key={image.url}
                  className="grid size-3 cursor-pointer place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
                  type="button"
                  aria-label={`Ver imagem ${index + 1} de ${images.length}`}
                  aria-current={index === active}
                  onClick={() => show(index)}
                >
                  <span
                    className={`block size-1.5 rounded-full transition-colors ${
                      index === active
                        ? "bg-foreground"
                        : "bg-foreground/30 hover:bg-foreground/60"
                    }`}
                  />
                </button>
              ))}
            </div>
          </>
        ) : null}

        {!product.hasStock ? (
          <span className="pointer-events-none absolute right-3 bottom-3 z-20 rounded-sm border border-foreground bg-background px-2 py-1 text-[0.58rem] uppercase tracking-[0.16em]">
            Esgotado
          </span>
        ) : null}
      </div>

      <div className="mt-4 flex flex-col gap-1.5">
        <h3 className="text-[0.7rem] uppercase leading-relaxed tracking-[0.14em]">
          <Link
            className="no-underline transition-opacity duration-300 hover:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground"
            href={`/produto/${product.slug}`}
          >
            {product.name}
          </Link>
        </h3>
        {colorGroups.length > 1 ? (
          <div className="flex items-center gap-1.5" role="group" aria-label="Cor">
            {colorGroups.map((color) => (
              <button
                key={color.name}
                className={`grid size-5 cursor-pointer place-items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${
                  color.name === (group?.name ?? null)
                    ? "border-foreground"
                    : "border-transparent"
                }`}
                type="button"
                aria-label={`Ver ${product.name} em ${color.name}`}
                aria-pressed={color.name === (group?.name ?? null)}
                onClick={() => pickColor(color.name)}
              >
                <span
                  className="block size-3.5 rounded-full border border-foreground/15"
                  style={color.hex ? { backgroundColor: color.hex } : undefined}
                />
              </button>
            ))}
          </div>
        ) : null}
        <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="text-sm">{formatPrice(product.priceCents)}</span>
          {product.compareAtPriceCents ? (
            <span className="text-xs text-foreground-muted line-through">
              {formatPrice(product.compareAtPriceCents)}
            </span>
          ) : null}
          {discount ? (
            <span className="text-xs font-medium whitespace-nowrap">
              {discount}% off
            </span>
          ) : null}
        </p>
      </div>
    </div>
  );
}
"use client";

import {
  IconChevronLeft,
  IconChevronRight,
  IconHeart,
} from "@tabler/icons-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import type { ProductListItem, ProductSize } from "../../lib/api";
import { ApiError, useAuth } from "../../lib/auth";
import { flyToFavorites } from "../../lib/bag";
import { discountPercent, formatPrice, sizeLabel, SIZE_ORDER } from "../../lib/catalog";
import { notifyError } from "../../lib/toast";
import {
  loadFavorites,
  resetFavorites,
  setFavorite,
  useFavoriteIds,
} from "../../lib/favorites";

type ProductCardProps = {
  product: ProductListItem;
  priority?: boolean;
};

type GalleryImage = ProductListItem["images"][number];

function subscribeMobile(listener: () => void) {
  const query = window.matchMedia("(max-width: 1023px)");
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}

function isMobileViewport() {
  return window.matchMedia("(max-width: 1023px)").matches;
}

function sameColor(a: string, b: string): boolean {
  return (
    a.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR") ===
    b.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR")
  );
}

export default function ProductCard({ product, priority }: ProductCardProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { status } = useAuth();
  const favoriteIds = useFavoriteIds();
  const isMobile = useSyncExternalStore(
    subscribeMobile,
    isMobileViewport,
    () => false,
  );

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

  const [cardEl, setCardEl] = useState<HTMLDivElement | null>(null);
  const imageRef = useRef<HTMLDivElement | null>(null);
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
  const [busy, setBusy] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickColorName, setPickColorName] = useState<string | null>(null);
  const [pickSize, setPickSize] = useState<ProductSize | null>(null);
  // The grid downloads only the cover and the second photo. Other photos load
  // the first time the user navigates to them.
  const [loaded, setLoaded] = useState<number[]>([0, 1]);

  useEffect(() => {
    if (status === "authenticated") {
      void loadFavorites();
    } else if (status === "anonymous") {
      resetFavorites();
    }
  }, [status]);

  const variants = product.variants ?? [];
  const inStock = variants.filter((variant) => variant.stockQuantity > 0);
  const forColor = group
    ? variants.filter((variant) => sameColor(variant.colorName, group.name))
    : [];
  const selected =
    forColor.find((variant) => variant.stockQuantity > 0) ??
    inStock[0] ??
    null;
  const selectedFavorited = selected ? favoriteIds.has(selected.id) : false;
  const hasAnyFavorite = variants.some((variant) => favoriteIds.has(variant.id));

  const pickerColors: string[] = [];

  for (const variant of inStock) {
    if (!pickerColors.some((name) => sameColor(name, variant.colorName))) {
      pickerColors.push(variant.colorName);
    }
  }

  const pickerSizes = SIZE_ORDER.filter((size) =>
    inStock.some(
      (variant) =>
        variant.size === size &&
        pickColorName !== null &&
        sameColor(variant.colorName, pickColorName),
    ),
  );

  const pickedVariant =
    pickColorName && pickSize
      ? (inStock.find(
          (variant) =>
            sameColor(variant.colorName, pickColorName) &&
            variant.size === pickSize,
        ) ?? null)
      : null;
  const pickedVariantFavorited = pickedVariant
    ? favoriteIds.has(pickedVariant.id)
    : false;

  useEffect(() => {
    if (!pickerOpen) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPickerOpen(false);
    };

    window.addEventListener("keydown", onKeyDown);

    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pickerOpen]);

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

  function requireLogin(): boolean {
    if (status === "authenticated") return true;

    router.push(`/entrar?next=${encodeURIComponent(pathname)}`);
    return false;
  }

  function openPicker() {
    const favoritedForColor = group
      ? inStock.find(
          (variant) =>
            sameColor(variant.colorName, group.name) &&
            favoriteIds.has(variant.id),
        )
      : undefined;
    const firstFavorited = inStock.find((variant) =>
      favoriteIds.has(variant.id),
    );
    const initialVariant = favoritedForColor ?? firstFavorited;

    const initialColor =
      initialVariant?.colorName ??
      inStock.find((variant) =>
        group ? sameColor(variant.colorName, group.name) : false,
      )?.colorName ??
      inStock[0]?.colorName ??
      null;
    const initialSize =
      initialVariant?.size ??
      (initialColor
        ? (inStock.find(
            (variant) =>
              sameColor(variant.colorName, initialColor) && variant.stockQuantity > 0,
          )?.size ?? null)
        : null);

    setPickColorName(initialColor);
    setPickSize(initialSize);
    setPickerOpen(true);
  }

  async function addFavorite(variantId: string) {
    if (busy) return;

    setBusy(true);

    try {
      await setFavorite(variantId, true);
      setPickerOpen(false);
      flyToFavorites(
        imageRef.current,
        images[active]?.url ?? images[0]?.url ?? product.imageUrl,
      );
    } catch (caught) {
      notifyError(
        caught instanceof ApiError
          ? caught.message
          : "Não foi possível atualizar os favoritos.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function removeFavorite(variantId: string) {
    if (busy) return;

    setBusy(true);

    try {
      await setFavorite(variantId, false);
      setPickerOpen(false);
    } catch (caught) {
      notifyError(
        caught instanceof ApiError
          ? caught.message
          : "Não foi possível atualizar os favoritos.",
      );
    } finally {
      setBusy(false);
    }
  }

  function onHeartClick() {
    if (!selected || busy) return;

    if (!requireLogin()) return;

    openPicker();
  }

  function confirmPicker() {
    if (!pickedVariant) return;

    if (pickedVariantFavorited) {
      void removeFavorite(pickedVariant.id);
      return;
    }

    void addFavorite(pickedVariant.id);
  }

  return (
    <div ref={setCardEl} className="group rounded-xl" data-no-reveal>
      <div
        className="relative aspect-4/5 w-full overflow-hidden rounded-xl bg-foreground/5"
        onPointerEnter={() => {
          if (multiple) setActive(1);
        }}
        onPointerLeave={() => {
          setActive(0);
        }}
      >
        <div ref={imageRef} className="absolute inset-0">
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
        </div>

        <Link
          className="absolute inset-0 z-10 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-foreground"
          href={`/produto/${product.slug}`}
          aria-label={`Ver ${product.name}`}
        />

        <button
          data-no-spring
          className="absolute top-1.5 right-1.5 z-20 grid size-9 cursor-pointer place-items-center rounded-full border border-border bg-background/90 text-foreground backdrop-blur-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40"
          type="button"
          disabled={!selected || busy}
          aria-label={
            selectedFavorited
              ? `Remover ${product.name} dos favoritos`
              : `Salvar ${product.name} nos favoritos`
          }
          aria-pressed={hasAnyFavorite}
          onClick={onHeartClick}
        >
          <IconHeart
            data-interaction-heart
            className="size-4"
            stroke={1.5}
            fill={hasAnyFavorite ? "currentColor" : "none"}
            aria-hidden="true"
          />
        </button>

        {multiple ? (
          <>
            <button
              data-no-spring
              className="absolute top-1/2 left-2 z-20 grid size-9 -translate-y-1/2 cursor-pointer place-items-center rounded-full border border-border bg-background/90 text-foreground opacity-0 backdrop-blur-sm transition-opacity duration-200 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground group-hover:opacity-100"
              type="button"
              aria-label="Imagem anterior"
              onClick={() => step(-1)}
            >
              <IconChevronLeft data-navigation-arrow="backward" className="size-4" stroke={1.5} aria-hidden="true" />
            </button>

            <button
              data-no-spring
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
                  data-no-spring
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

      {pickerOpen
        ? createPortal(
            <div
              className={`fixed inset-0 z-2000 flex items-center justify-center bg-scrim/50 p-4 backdrop-blur-sm ${
                isMobile ? "" : "rounded-xl"
              }`}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPickerOpen(false);
          }}
        >
          <div
            className="w-full max-w-xs rounded-xl border border-border bg-background p-5 text-left normal-case tracking-normal text-foreground shadow-[0_18px_40px_rgba(0,0,0,0.25)]"
            role="dialog"
            aria-modal="true"
            aria-labelledby={`fav-picker-title-${product.id}`}
          >
            <p className="text-[0.6rem] uppercase tracking-[0.2em] text-foreground-muted">
              Favoritar
            </p>
            <h4
              id={`fav-picker-title-${product.id}`}
              className="mt-1 text-sm uppercase tracking-[0.12em]"
            >
              {product.name}
            </h4>

            <fieldset className="mt-4">
              <legend className="text-[0.58rem] uppercase tracking-[0.2em] text-foreground-muted">
                Cor
              </legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {pickerColors.map((name) => {
                  const active = pickColorName
                    ? sameColor(pickColorName, name)
                    : false;
                  const hex =
                    variants.find((variant) => sameColor(variant.colorName, name))
                      ?.colorHex ?? null;

                  return (
                    <button
                      key={name}
                      className={`flex min-h-9 cursor-pointer items-center gap-2 rounded-sm border px-2.5 text-[0.62rem] uppercase tracking-[0.12em] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${
                        active ? "border-foreground" : "border-border"
                      }`}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setPickColorName(name);
                        const nextSize = inStock.find(
                          (variant) =>
                            sameColor(variant.colorName, name) &&
                            variant.stockQuantity > 0,
                        )?.size;
                        setPickSize(nextSize ?? null);
                      }}
                    >
                      <span
                        className="size-3 rounded-full border border-border"
                        style={{ backgroundColor: hex ?? "transparent" }}
                        aria-hidden="true"
                      />
                      {name}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <fieldset className="mt-4">
              <legend className="text-[0.58rem] uppercase tracking-[0.2em] text-foreground-muted">
                Tamanho
              </legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {pickerSizes.map((size) => {
                  const active = pickSize === size;

                  return (
                    <button
                      key={size}
                      className={`grid min-h-9 min-w-9 cursor-pointer place-items-center rounded-sm border px-2 text-[0.62rem] uppercase tracking-widest transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${
                        active
                          ? "border-foreground bg-foreground text-background"
                          : "border-border"
                      }`}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setPickSize(size);
                      }}
                    >
                      {sizeLabel(size)}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <div className="mt-5 flex flex-col gap-2">
              {pickedVariantFavorited ? (
                <button
                  className="flex min-h-10 w-full cursor-pointer items-center justify-center rounded-full border border-foreground bg-transparent px-4 text-[0.6rem] uppercase tracking-[0.18em] text-foreground transition-colors hover:bg-foreground hover:text-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40"
                  type="button"
                  disabled={!pickedVariant || busy}
                  onClick={confirmPicker}
                >
                  {busy ? "Aguarde..." : "Remover dos favoritos"}
                </button>
              ) : (
                <button
                  className="flex min-h-10 w-full cursor-pointer items-center justify-center rounded-full border border-foreground bg-foreground px-4 text-[0.6rem] uppercase tracking-[0.18em] text-background transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40"
                  type="button"
                  disabled={!pickedVariant || busy}
                  onClick={confirmPicker}
                >
                  {busy ? "Aguarde..." : "Favoritar"}
                </button>
              )}
              <button
                className="min-h-9 cursor-pointer rounded-full border-0 bg-transparent px-4 text-[0.6rem] uppercase tracking-[0.18em] text-foreground-muted transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
                type="button"
                onClick={() => setPickerOpen(false)}
              >
                Cancelar
              </button>
                </div>
              </div>
            </div>,
            isMobile ? document.body : (cardEl ?? document.body),
          )
        : null}
    </div>
  );
}

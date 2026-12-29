"use client";

import { IconHeart, IconX } from "@tabler/icons-react";
import Image from "next/image";
import { useEffect, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";

import AnimatedDialog from "../AnimatedDialog";
import { useProductColor } from "../ProductColor";

type GalleryImage = {
  url: string;
  alt: string;
  colorName?: string | null;
};

type ProductGalleryProps = {
  name: string;
  images: GalleryImage[];
};

const ZOOM_SCALE = 2;

function sameColor(a: string, b: string): boolean {
  return (
    a.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR") ===
    b.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR")
  );
}

export default function ProductGallery({ name, images }: ProductGalleryProps) {
  const shared = useProductColor();
  const colorName = shared?.colorName ?? null;
  const liked = shared?.favorited ?? false;
  const favoriteDisabled = !shared?.selected || shared.favoriteBusy;
  // Keep the selected image for its color, and show the first image when the
  // selected color changes.
  const [picked, setPicked] = useState<{
    color: string | null;
    index: number;
  } | null>(null);
  // Show images for the selected color, falling back to all product images
  // when that color has no associated images.
  const colorImages =
    colorName === null
      ? []
      : images.filter(
          (item) =>
            Boolean(item.colorName) &&
            sameColor(item.colorName as string, colorName),
        );
  const list = colorImages.length > 0 ? colorImages : images;
  const active =
    picked && picked.color === colorName && picked.index < list.length
      ? picked.index
      : 0;
  const [open, setOpen] = useState(false);
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const image = list[active] ?? list[0];
  const multiple = list.length > 1;

  function show(index: number) {
    setPicked({ color: colorName, index });
    setZoom(null);
  }

  function step(direction: number) {
    show((active + direction + list.length) % list.length);
  }

  useEffect(() => {
    if (!open) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
      if (event.key === "ArrowLeft") step(-1);
      if (event.key === "ArrowRight") step(1);
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, list.length]);

  function handleZoom(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "mouse") return;

    const rect = event.currentTarget.getBoundingClientRect();
    setZoom({
      x: Math.min(100, Math.max(0, ((event.clientX - rect.left) / rect.width) * 100)),
      y: Math.min(100, Math.max(0, ((event.clientY - rect.top) / rect.height) * 100)),
    });
  }

  return (
    <div data-no-reveal>
      <div
        className={
          multiple
            ? "grid grid-cols-[3rem_minmax(0,1fr)] gap-3 sm:grid-cols-[4rem_minmax(0,1fr)] sm:gap-4"
            : "grid grid-cols-1"
        }
      >
        {multiple ? (
          <div className="flex flex-col gap-2">
            {list.map((item, index) => (
              <button
                key={item.url}
                className={`relative aspect-square w-full cursor-pointer overflow-hidden rounded-sm border bg-foreground/5 transition-[border-color] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${
                  index === active
                    ? "border-foreground"
                    : "border-border"
                }`}
                type="button"
                aria-label={`Ver imagem ${index + 1} de ${list.length}`}
                aria-current={index === active}
                onClick={() => show(index)}
              >
                <Image
                  className="object-contain"
                  src={item.url}
                  alt={`${item.alt || name} - imagem ${index + 1} de ${list.length}`}
                  fill
                  sizes="4rem"
                />
              </button>
            ))}
          </div>
        ) : null}

        <div className="group relative aspect-4/5 w-full overflow-hidden rounded-xl bg-foreground/5">
          {image ? (
            <Image
              key={image.url}
              className="image-fade object-contain"
              src={image.url}
              alt={image.alt || name}
              fill
              priority
              sizes="(max-width: 1024px) 100vw, 55vw"
            />
          ) : (
            <div
              className="grid h-full place-items-center text-[0.6rem] uppercase tracking-[0.2em] text-foreground-muted"
              aria-hidden="true"
            >
              Sem imagem
            </div>
          )}

          {zoom && image ? (
            <div
              className="pointer-events-none absolute inset-0 z-10 hidden [@media(hover:hover)]:block"
              style={{
                backgroundImage: `url(${image.url})`,
                backgroundSize: `${ZOOM_SCALE * 100}%`,
                backgroundPosition: `${zoom.x}% ${zoom.y}%`,
                backgroundRepeat: "no-repeat",
              }}
              aria-hidden="true"
            />
          ) : null}

          <div
            className="absolute inset-0 z-20"
            onPointerMove={handleZoom}
            onPointerLeave={() => setZoom(null)}
          >
            <button
              className="absolute inset-0 cursor-zoom-in focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-foreground"
              type="button"
              aria-label={`Ver ${name} em tela cheia`}
              onClick={() => {
                setZoom(null);
                setOpen(true);
              }}
            />
          </div>

          <button
            data-no-spring
            className="absolute top-3 right-3 z-30 grid size-9 cursor-pointer place-items-center rounded-full border border-border bg-background/90 text-foreground backdrop-blur-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40"
            type="button"
            disabled={favoriteDisabled}
            aria-label={
              liked ? `Remover ${name} dos favoritos` : `Salvar ${name} nos favoritos`
            }
            aria-pressed={liked}
            onClick={() => {
              void shared?.toggleFavorite();
            }}
          >
            <IconHeart
              data-interaction-heart
              className="size-4"
              stroke={1.5}
              fill={liked ? "currentColor" : "none"}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      <p className="sr-only" aria-live="polite">
        {multiple ? `Imagem ${active + 1} de ${list.length}` : ""}
      </p>

      <AnimatedDialog
        open={open && Boolean(image)}
        overlayClassName="fixed inset-0 z-50 flex flex-col bg-background/95 backdrop-blur-sm"
        panelClassName="flex min-h-0 flex-1 flex-col"
        ariaLabel={`${name} em tela cheia`}
        closeOnBackdrop={false}
      >
        {image ? (
          <>
          <div className="flex items-center justify-between px-5 py-4">
            <span className="text-[0.58rem] uppercase tracking-[0.2em] text-foreground-muted">
              {active + 1} / {list.length}
            </span>
            <button
              data-no-spring
              className="grid size-10 cursor-pointer place-items-center rounded-full border border-border bg-background text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
              type="button"
              aria-label="Fechar tela cheia"
              onClick={() => setOpen(false)}
            >
              <IconX className="size-5" stroke={1.5} aria-hidden="true" />
            </button>
          </div>

          <div className="relative min-h-0 flex-1 overflow-hidden">
            <Image
              key={image.url}
              className="image-fade object-contain"
              src={image.url}
              alt={image.alt || name}
              fill
              sizes="100vw"
            />
          </div>

          {multiple ? (
            <div className="flex items-center justify-center gap-2 px-5 pb-6">
              {list.map((item, index) => (
                <button
                  key={item.url}
                  className={`relative size-14 cursor-pointer overflow-hidden rounded-sm border bg-foreground/5 transition-[border-color] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${
                    index === active
                      ? "border-foreground"
                      : "border-border"
                  }`}
                  type="button"
                  aria-label={`Ver imagem ${index + 1} de ${list.length}`}
                  aria-current={index === active}
                  onClick={() => show(index)}
                >
                  <Image
                    className="object-contain"
                    src={item.url}
                    alt={`${item.alt || name} - imagem ${index + 1} de ${list.length}`}
                    fill
                    sizes="3.5rem"
                  />
                </button>
              ))}
            </div>
          ) : null}
          </>
        ) : null}
      </AnimatedDialog>
    </div>
  );
}

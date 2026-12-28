"use client";

import {
  IconArrowRight,
  IconSearch,
  IconSparkles,
  IconX,
} from "@tabler/icons-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import {
  publicUploadUrl,
  type ProductListItem,
  type SearchResponse,
} from "../../lib/api";
import { openAgentChat } from "../../lib/agentChat";
import { apiFetch } from "../../lib/auth";
import { formatPrice } from "../../lib/catalog";
import styles from "./search.module.css";
import { centerInPanel, prefersReducedMotion } from "./interaction";

type HeaderSearchProps = {
  onOpenChange: (open: boolean) => void;
  triggerClassName: string;
  overFeaturedImages?: boolean;
};

const DRAG_IN_MS = 260;
const DRAG_OUT_MS = 240;
const PANEL_OPEN_MS = 340;
const SUGGESTION_DEBOUNCE_MS = 180;
const SUGGESTION_LIMIT = 6;
const MOBILE_SUGGESTION_LIMIT = 4;
const RECENT_LIMIT = 4;

/** The API returns `/uploads/...`; browsers load them through the Next proxy. */
function withPublicImages(product: ProductListItem): ProductListItem {
  return {
    ...product,
    imageUrl: product.imageUrl ? publicUploadUrl(product.imageUrl) : null,
    images: product.images.map((image) => ({
      ...image,
      url: publicUploadUrl(image.url),
    })),
  };
}

export default function HeaderSearch({
  onOpenChange,
  triggerClassName,
  overFeaturedImages = false,
}: HeaderSearchProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [holdIcon, setHoldIcon] = useState(false);
  const [query, setQuery] = useState("");
  const [panelItems, setPanelItems] = useState<ProductListItem[]>([]);
  const [panelColor, setPanelColor] = useState<string | null>(null);
  const [panelLoading, setPanelLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelIconRef = useRef<HTMLButtonElement | null>(null);
  const dragRef = useRef<Animation | null>(null);
  const closingFromRef = useRef<{ x: number; y: number } | null>(null);
  const openingRef = useRef(false);
  const holdTimerRef = useRef<number | null>(null);

  const trimmedQuery = query.trim();

  useEffect(() => {
    if (isOpen) inputRef.current?.focus();
  }, [isOpen]);

  useEffect(() => {
    return () => {
      dragRef.current?.cancel();

      if (holdTimerRef.current) window.clearTimeout(holdTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    const activeQuery = query.trim();

    const load = async () => {
      setPanelLoading(true);

      try {
        if (!activeQuery) {
          const recent = await apiFetch<ProductListItem[]>(
            `/products/recently-viewed?limit=${RECENT_LIMIT}`,
          );

          if (cancelled) return;

          setPanelItems(
            (Array.isArray(recent) ? recent : []).map(withPublicImages),
          );
          setPanelColor(null);
          return;
        }

        const data = await apiFetch<SearchResponse>(
          `/products/search?q=${encodeURIComponent(activeQuery)}&limit=${SUGGESTION_LIMIT}`,
        );

        if (cancelled) return;

        setPanelItems((data?.items ?? []).map(withPublicImages));
        setPanelColor(data?.color ?? null);
      } catch {
        if (cancelled) return;

        setPanelItems([]);
        setPanelColor(null);
      } finally {
        if (!cancelled) setPanelLoading(false);
      }
    };

    if (!activeQuery) {
      void load();

      return () => {
        cancelled = true;
      };
    }

    const timer = window.setTimeout(() => {
      void load();
    }, SUGGESTION_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, query]);

  const updateOpenState = (open: boolean) => {
    setIsOpen(open);
    onOpenChange(open);
  };

  const closeSearch = () => {
    if (holdTimerRef.current) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }

    setHoldIcon(false);
    dragRef.current?.cancel();

    const form = formRef.current;
    const icon = panelIconRef.current;

    if (form && icon && !prefersReducedMotion()) {
      closingFromRef.current = centerInPanel(icon, form);
    }

    updateOpenState(false);
  };

  const openSearch = () => {
    const trigger = triggerRef.current;
    const form = formRef.current;
    const icon = panelIconRef.current;

    if (
      openingRef.current ||
      !trigger ||
      !form ||
      !icon ||
      window.innerWidth <= 1100 ||
      prefersReducedMotion()
    ) {
      updateOpenState(true);
      return;
    }

    const rect = trigger.getBoundingClientRect();
    const target = centerInPanel(icon, form);
    const dx = target.x - (rect.left + rect.width / 2);
    const dy = target.y - (rect.top + rect.height / 2);

    openingRef.current = true;

    const animation = trigger.animate(
      [
        { transform: "translate(0px, 0px)" },
        { transform: `translate(${dx * 0.86}px, ${dy * 0.86 - 6}px)`, offset: 0.72 },
        { transform: `translate(${dx}px, ${dy}px)` },
      ],
      {
        duration: DRAG_IN_MS,
        easing: "cubic-bezier(0.4, 0, 0.2, 1)",
        fill: "forwards",
      },
    );

    dragRef.current = animation;

    animation.onfinish = () => {
      openingRef.current = false;
      setHoldIcon(true);
      updateOpenState(true);

      holdTimerRef.current = window.setTimeout(() => {
        holdTimerRef.current = null;
        setHoldIcon(false);
      }, PANEL_OPEN_MS);
    };
  };

  const goToResults = () => {
    if (!trimmedQuery) return;

    closeSearch();
    router.push(`/busca?q=${encodeURIComponent(trimmedQuery)}`);
  };

  useLayoutEffect(() => {
    const origin = closingFromRef.current;

    if (isOpen || !origin) return;

    closingFromRef.current = null;

    const trigger = triggerRef.current;

    if (!trigger) return;

    const rect = trigger.getBoundingClientRect();
    const dx = origin.x - (rect.left + rect.width / 2);
    const dy = origin.y - (rect.top + rect.height / 2);

    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;

    dragRef.current = trigger.animate(
      [
        { transform: `translate(${dx}px, ${dy}px)`, opacity: 0, offset: 0 },
        { transform: "translate(0px, 0px)", opacity: 1, offset: 1 },
      ],
      { duration: DRAG_OUT_MS, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
  }, [isOpen]);

  const surfaceClasses = overFeaturedImages
    ? "border-media-contrast/15 bg-media-foreground text-media-contrast"
    : "border-border bg-background text-foreground";
  const thumbClasses = overFeaturedImages ? "bg-media-contrast/10" : "bg-foreground/5";
  const actionClasses = overFeaturedImages
    ? "border-media-contrast/20 hover:bg-media-contrast/10"
    : "border-border hover:bg-foreground/5";
  const showPanel =
    isOpen && (trimmedQuery.length > 0 || panelItems.length > 0 || panelLoading);

  return (
    <>
      {!isOpen || holdIcon ? (
        <button
          data-no-spring
          ref={triggerRef}
          type="button"
          className={`${triggerClassName} cursor-pointer ${
            holdIcon ? "pointer-events-none relative z-61" : ""
          }`}
          style={
            holdIcon
              ? {
                  color: overFeaturedImages
                    ? "var(--color-media-contrast)"
                    : "var(--color-foreground)",
                  transitionDuration: "80ms",
                }
              : undefined
          }
          aria-label="Pesquisar produto"
          aria-expanded={isOpen}
          aria-controls="header-search-form"
          onClick={openSearch}
        >
          <IconSearch
            stroke={1.75}
            className="size-5 shrink-0"
            aria-hidden="true"
          />
        </button>
      ) : null}

      <form
        ref={formRef}
        id="header-search-form"
        role="search"
        aria-label="Pesquisar produtos"
        aria-hidden={!isOpen}
        className={`${styles.panel} ${surfaceClasses} absolute z-60 flex h-10 items-center rounded-full border px-3 shadow-[0_12px_28px_rgba(0,0,0,0.12)] max-[1100px]:inset-x-[clamp(16px,4vw,48px)] max-[1100px]:top-full max-[1100px]:h-11 max-[1100px]:px-4 max-[1100px]:py-1 min-[1101px]:left-[calc(50%+clamp(12px,3vw,48px))] min-[1101px]:right-[clamp(216px,15vw,292px)] min-[1101px]:top-[calc(clamp(10px,1.6vw,22px)+14px)]`}
        data-open={isOpen}
        onSubmit={(event) => {
          event.preventDefault();
          goToResults();
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            closeSearch();
          }
        }}
        onBlur={(event) => {
          if (
            event.relatedTarget instanceof Node &&
            formRef.current?.contains(event.relatedTarget)
          ) {
            return;
          }

          closeSearch();
        }}
      >
        <button
          data-no-spring
          ref={panelIconRef}
          type="button"
          className="grid size-7 shrink-0 cursor-pointer place-items-center border-0 bg-transparent p-0 text-current"
          aria-label="Focar pesquisa"
          tabIndex={isOpen ? 0 : -1}
          onClick={() => inputRef.current?.focus()}
        >
          <IconSearch size={19} stroke={1.75} aria-hidden="true" />
        </button>
        <input
          ref={inputRef}
          className={`min-w-0 flex-1 border-0 bg-transparent px-2 text-sm tracking-normal text-current outline-none [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden ${
            overFeaturedImages
              ? "placeholder:text-media-contrast/50"
              : "placeholder:text-foreground-muted"
          }`}
          type="search"
          name="product-search"
          aria-label="Pesquisar produto"
          placeholder="O que você procura?"
          autoComplete="off"
          role="combobox"
          aria-expanded={showPanel}
          aria-controls="header-search-panel"
          tabIndex={isOpen ? 0 : -1}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {query ? (
          <button
            data-no-spring
            type="button"
            className="grid size-7 shrink-0 cursor-pointer place-items-center border-0 bg-transparent p-0 text-current opacity-70 transition-opacity duration-150 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
            aria-label="Apagar texto da pesquisa"
            tabIndex={isOpen ? 0 : -1}
            onClick={() => {
              setQuery("");
              inputRef.current?.focus();
            }}
          >
            <IconX size={17} stroke={1.75} aria-hidden="true" />
          </button>
        ) : null}

        {showPanel ? (
          <div
            id="header-search-panel"
            className={`absolute top-[calc(100%+8px)] right-0 left-0 z-70 rounded-2xl border p-4 text-left tracking-normal shadow-[0_18px_40px_rgba(0,0,0,0.18)] ${surfaceClasses}`}
          >
            <button
              data-no-spring
              type="button"
              className={`mb-3 flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-full border bg-transparent px-3 text-[0.6rem] uppercase tracking-[0.16em] text-current transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 ${actionClasses}`}
              onClick={() => {
                closeSearch();
                openAgentChat();
              }}
            >
              <span className="flex items-center gap-2">
                <IconSparkles size={16} stroke={1.75} aria-hidden="true" />
                Comprar com agente
              </span>
              <IconArrowRight
                size={14}
                aria-hidden="true"
                className="shrink-0"
              />
            </button>
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="text-[0.6rem] uppercase tracking-[0.18em] opacity-60">
                {trimmedQuery ? "Sugestões" : "Vistos recentemente"}
              </p>
              {panelColor ? (
                <span className="text-[0.58rem] uppercase tracking-[0.14em] opacity-70">
                  Cor: {panelColor}
                </span>
              ) : null}
            </div>

            {panelLoading && panelItems.length === 0 ? (
              <p className="py-6 text-center text-xs opacity-60">
                Buscando produtos...
              </p>
            ) : panelItems.length === 0 ? (
              <p className="py-4 text-center text-xs opacity-70">
                {trimmedQuery
                  ? `Nenhum produto encontrado para “${trimmedQuery}”.`
                  : "Nenhum produto visto recentemente."}
              </p>
            ) : (
              <ul className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-4">
                {panelItems.map((product, index) => (
                  <li
                    key={product.id}
                    className={`min-w-0 ${index >= MOBILE_SUGGESTION_LIMIT ? "max-sm:hidden" : ""}`}
                  >
                    <Link
                      href={`/produto/${product.slug}`}
                      className="group/item block min-w-0 text-current no-underline focus-visible:outline-2 focus-visible:outline-offset-2"
                    >
                      <span
                        className={`relative block aspect-square w-full overflow-hidden rounded-lg ${thumbClasses}`}
                      >
                        {product.imageUrl ? (
                          <Image
                            src={product.imageUrl}
                            alt={product.imageAlt || product.name}
                            fill
                            sizes="(max-width: 640px) 45vw, 140px"
                            className="object-contain"
                          />
                        ) : null}
                      </span>
                      <span className="mt-2 block truncate text-[0.62rem] uppercase leading-relaxed tracking-[0.1em] transition-opacity duration-150 group-hover/item:opacity-70">
                        {product.name}
                      </span>
                      <span className="mt-0.5 block text-xs">
                        {formatPrice(product.priceCents)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}

            {trimmedQuery ? (
              <button
                data-no-spring
                type="button"
                className={`mt-4 flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-lg border bg-transparent px-3 text-[0.6rem] uppercase tracking-[0.16em] text-current transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 ${actionClasses}`}
                onClick={goToResults}
              >
                <span className="truncate">
                  Ver resultados para “{trimmedQuery}”
                </span>
                <IconArrowRight size={14} aria-hidden="true" className="shrink-0" />
              </button>
            ) : null}
          </div>
        ) : null}
      </form>
    </>
  );
}

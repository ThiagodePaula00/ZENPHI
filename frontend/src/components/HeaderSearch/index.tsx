"use client";

import { IconSearch, IconX } from "@tabler/icons-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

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

export default function HeaderSearch({
  onOpenChange,
  triggerClassName,
  overFeaturedImages = false,
}: HeaderSearchProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [holdIcon, setHoldIcon] = useState(false);
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelIconRef = useRef<HTMLButtonElement | null>(null);
  const dragRef = useRef<Animation | null>(null);
  const closingFromRef = useRef<{ x: number; y: number } | null>(null);
  const openingRef = useRef(false);
  const holdTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (isOpen) inputRef.current?.focus();
  }, [isOpen]);

  useEffect(() => {
    return () => {
      dragRef.current?.cancel();

      if (holdTimerRef.current) window.clearTimeout(holdTimerRef.current);
    };
  }, []);

  const updateOpenState = (open: boolean) => {
    setIsOpen(open);
    onOpenChange(open);
  };

  const closeIfEmpty = () => {
    if (!query.trim()) closeSearch();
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
        className={`${styles.panel} absolute z-60 flex h-10 items-center rounded-full border px-3 shadow-[0_12px_28px_rgba(0,0,0,0.12)] max-[1100px]:inset-x-[clamp(16px,4vw,48px)] max-[1100px]:top-full max-[1100px]:h-11 max-[1100px]:px-4 max-[1100px]:py-1 min-[1101px]:left-[calc(50%+clamp(12px,3vw,48px))] min-[1101px]:right-[clamp(180px,13vw,260px)] min-[1101px]:top-[calc(clamp(10px,1.6vw,22px)+14px)] ${
          overFeaturedImages
            ? "border-media-contrast/15 bg-media-foreground/95 text-media-contrast"
            : "border-border bg-background/95 text-foreground"
        }`}
        data-open={isOpen}
        onSubmit={(event) => event.preventDefault()}
        onBlur={(event) => {
          if (
            event.relatedTarget instanceof Node &&
            formRef.current?.contains(event.relatedTarget)
          ) {
            return;
          }

          closeIfEmpty();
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
          placeholder="Pesquisar produto"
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
      </form>
    </>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  IconHeart,
  IconMenu2,
  IconShield,
  IconShoppingCart,
  IconSparkles,
  IconUser,
  IconX,
  type Icon,
} from "@tabler/icons-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import AdminNotificationBell from "../AdminNotificationBell";
import OfferMarquee from "../OfferMarquee";
import HeaderSearch from "../HeaderSearch";
import ThemeToggle from "../ThemeToggle";
import { openAgentChat } from "../../lib/agentChat";
import { getBagCount, subscribeBag } from "../../lib/bag";
import { useAuth } from "../../lib/auth";
import {
  loadFavorites,
  resetFavorites,
  useFavoriteIds,
} from "../../lib/favorites";

type NavItem = {
  label: string;
  href: string;
};

const mainNav: NavItem[] = [
  { label: "CAMISETAS", href: "/camisetas" },
  { label: "CALÇAS", href: "/calcas" },
  { label: "CASACOS", href: "/casacos" },
  { label: "SHORTS", href: "/shorts" },
  { label: "ACESSÓRIOS", href: "/acessorios" },
];

const favoritesNav: NavItem & { icon: Icon } = {
  label: "Favoritos",
  href: "/favoritos",
  icon: IconHeart,
};

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export default function Header() {
  const pathname = usePathname();
  const isHomePage = pathname === "/";
  const headerRef = useRef<HTMLElement | null>(null);
  const cartRef = useRef<HTMLAnchorElement | null>(null);
  const badgeRef = useRef<HTMLSpanElement | null>(null);

  const [overFeatured, setOverFeatured] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [showHeader, setShowHeader] = useState(true);

  const { status, user } = useAuth();
  const favoriteIds = useFavoriteIds();
  const accountNav: NavItem & { icon: Icon } =
    status === "authenticated" && user?.role === "admin"
      ? { label: "Admin", href: "/admin", icon: IconShield }
      : { label: "Conta", href: "/conta", icon: IconUser };
  const serviceNav = [accountNav, favoritesNav];

  const bagCount = useSyncExternalStore(subscribeBag, getBagCount, () => 0);
  const favoriteCount = favoriteIds.size;
  const previousCount = useRef(bagCount);

  useEffect(() => {
    if (status === "authenticated") {
      void loadFavorites();
    } else if (status === "anonymous") {
      resetFavorites();
    }
  }, [status]);

  useEffect(() => {
    if (!isHomePage) return;

    const featuredImages = document.getElementById("featured-images");

    if (!featuredImages) {
      const resetFrame = window.requestAnimationFrame(() =>
        setOverFeatured(false),
      );

      return () => window.cancelAnimationFrame(resetFrame);
    }

    let frameId = 0;

    const update = () => {
      const headerHeight = headerRef.current?.offsetHeight ?? 0;
      const bounds = featuredImages.getBoundingClientRect();

      frameId = 0;
      setOverFeatured(
        bounds.top <= headerHeight && bounds.bottom > headerHeight,
      );
    };

    const requestUpdate = () => {
      if (frameId) return;
      frameId = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", requestUpdate, { passive: true });
    window.addEventListener("resize", requestUpdate);

    return () => {
      window.removeEventListener("scroll", requestUpdate);
      window.removeEventListener("resize", requestUpdate);

      if (frameId) window.cancelAnimationFrame(frameId);
    };
  }, [isHomePage]);

  useEffect(() => {
    let previousScrollY = window.scrollY;
    let accumulatedScroll = 0;

    const updateOfferVisibility = () => {
      const currentScrollY = window.scrollY;
      const scrollDifference = currentScrollY - previousScrollY;

      if (currentScrollY <= 80) {
        setShowHeader(true);
        accumulatedScroll = 0;
      } else if (scrollDifference !== 0) {
        if (Math.sign(scrollDifference) !== Math.sign(accumulatedScroll)) {
          accumulatedScroll = scrollDifference;
        } else {
          accumulatedScroll += scrollDifference;
        }

        if (Math.abs(accumulatedScroll) >= 8) {
          setShowHeader(accumulatedScroll < 0);
          accumulatedScroll = 0;
        }
      }

      previousScrollY = currentScrollY;
    };

    window.addEventListener("scroll", updateOfferVisibility, {
      passive: true,
    });

    return () => {
      window.removeEventListener("scroll", updateOfferVisibility);
    };
  }, []);

  useEffect(() => {
    if (bagCount === previousCount.current) return;

    previousCount.current = bagCount;

    const cart = cartRef.current;
    const badge = badgeRef.current;

    if (!cart || bagCount === 0 || prefersReducedMotion()) return;

    cart.animate(
      [
        { transform: "scale(1) rotate(0deg)" },
        { transform: "scale(1.28) rotate(-8deg)", offset: 0.25 },
        { transform: "scale(0.94) rotate(4deg)", offset: 0.6 },
        { transform: "scale(1) rotate(0deg)" },
      ],
      { duration: 520, easing: "ease-out" },
    );

    badge?.animate(
      [
        { transform: "scale(0)" },
        { transform: "scale(1.45)", offset: 0.6 },
        { transform: "scale(1)" },
      ],
      { duration: 420, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)" },
    );
  }, [bagCount]);

  useEffect(() => {
    if (!menuOpen) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };

    const onResize = () => {
      if (window.innerWidth > 1100) setMenuOpen(false);
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onResize);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onResize);
    };
  }, [menuOpen]);

  // Only the home page shows the showcase behind the header, so the measured
  // value is ignored on every other page.
  const overFeaturedImages = isHomePage && overFeatured;
  const onThemedSurface = !overFeaturedImages;

  const linkClasses = `relative inline-flex items-center gap-1.5 whitespace-nowrap no-underline transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-4 ${
    onThemedSurface
      ? "text-foreground/70 hover:text-foreground focus-visible:outline-foreground"
      : "text-media-foreground/80 hover:text-media-foreground focus-visible:outline-media-foreground"
  }`;

  const tooltipClasses = `pointer-events-none absolute top-full right-0 mt-2 rounded px-2 py-1 text-[0.6rem] tracking-[0.12em] opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100 ${
    onThemedSurface
      ? "bg-foreground text-background"
      : "bg-scrim/85 text-media-foreground"
  }`;

  return (
    <header
      ref={headerRef}
      className={`${isHomePage ? "fixed inset-x-0 top-0" : "sticky top-0"} z-50 grid grid-cols-[1fr_auto_1fr] items-center gap-x-[clamp(12px,2vw,28px)] gap-y-0 px-[clamp(16px,4vw,48px)] pt-[clamp(10px,1.6vw,22px)] text-[0.68rem] uppercase tracking-[0.16em] transition-[transform,background-color] duration-300 ease-in-out max-[560px]:text-[0.62rem] ${
        !showHeader && !menuOpen ? "pointer-events-none" : ""
      } ${
        overFeaturedImages
          ? "bg-transparent text-media-foreground"
          : "bg-background text-foreground"
      }`}
      style={{
        transform:
          showHeader || menuOpen ? "translateY(0)" : "translateY(-100%)",
      }}
    >
      <button
        data-no-spring
        className={`hidden size-9 cursor-pointer place-items-center border-0 bg-none p-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-4 max-[1100px]:grid ${
          onThemedSurface
            ? "text-foreground focus-visible:outline-foreground"
            : "text-media-foreground focus-visible:outline-media-foreground"
        }`}
        type="button"
        aria-label={menuOpen ? "Fechar menu" : "Abrir menu"}
        aria-expanded={menuOpen}
        aria-controls="mobile-menu"
        onClick={() => setMenuOpen((current) => !current)}
      >
        {menuOpen ? (
          <IconX className="size-5.5" stroke={1.5} aria-hidden="true" />
        ) : (
          <IconMenu2 className="size-5.5" stroke={1.5} aria-hidden="true" />
        )}
      </button>

      <nav
        className="flex flex-nowrap gap-[clamp(14px,1.8vw,30px)] max-[1100px]:hidden"
        aria-label="Categorias"
      >
        {mainNav.map((item) => (
          <Link
            key={item.label}
            className={linkClasses}
            href={item.href}
          >
            {item.label}
          </Link>
        ))}
      </nav>

      <Link
        className={`flex items-center justify-self-center rounded-sm transition-opacity duration-150 hover:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-4 ${
          onThemedSurface
            ? "text-foreground focus-visible:outline-foreground"
            : "text-media-foreground focus-visible:outline-media-foreground"
        }`}
        href="/"
        aria-label="ZENϕ, página inicial"
      >
        <span
          className="block aspect-854/369 h-6 bg-current mask-contain mask-center mask-no-repeat mask-[url('/logo.svg')] min-[560px]:h-7"
          aria-hidden="true"
        />
      </Link>

      <div className="flex items-center justify-end gap-[clamp(10px,1.6vw,26px)]">
        <nav
          className="flex items-center gap-[clamp(10px,1.6vw,26px)]"
          aria-label="Atendimento"
        >
          <HeaderSearch
            onOpenChange={setSearchOpen}
            overFeaturedImages={overFeaturedImages}
            triggerClassName={`${linkClasses} group`}
          />
          <button
            data-no-spring
            type="button"
            className={`${linkClasses} group cursor-pointer border-0 bg-transparent p-0`}
            aria-label="Abrir assistente de compras"
            title="Assistente"
            onClick={openAgentChat}
          >
            <IconSparkles
              stroke={1.75}
              className="size-5 shrink-0"
              aria-hidden="true"
            />
            <span aria-hidden="true" className={tooltipClasses}>
              Assistente
            </span>
          </button>
          <AdminNotificationBell
            onThemedSurface={onThemedSurface}
            linkClasses={linkClasses}
            tooltipClasses={tooltipClasses}
          />
          {serviceNav.map((item) => {
            const ItemIcon = item.icon;

            return (
              <Link
                data-press-feedback
                data-favorites-target={item.label === "Favoritos" ? "" : undefined}
                key={item.label}
                className={`${linkClasses} group`}
                href={item.href}
                aria-label={
                  item.label === "Favoritos" && favoriteCount > 0
                    ? `Favoritos, ${favoriteCount} ${
                        favoriteCount === 1 ? "item" : "itens"
                      }`
                    : item.label
                }
                title={item.label}
              >
                <span className="relative block">
                  <ItemIcon
                    data-interaction-heart={item.label === "Favoritos" ? "" : undefined}
                    stroke={1.75}
                    className="size-5 shrink-0"
                    aria-hidden="true"
                  />
                  {item.label === "Favoritos" && favoriteCount > 0 ? (
                    <span
                      aria-hidden="true"
                      className={`absolute -top-2 -right-2.5 grid h-4.5 min-w-4.5 place-items-center rounded-full px-1 text-[0.55rem] leading-none tracking-normal ${
                        onThemedSurface
                          ? "bg-foreground text-background"
                          : "bg-media-foreground text-media-contrast"
                      }`}
                    >
                      {favoriteCount > 9 ? "9+" : favoriteCount}
                    </span>
                  ) : null}
                </span>
                <span aria-hidden="true" className={tooltipClasses}>
                  {item.label}
                </span>
              </Link>
            );
          })}

          <Link
            ref={cartRef}
            data-press-feedback
            data-bag-target
            className={`${linkClasses} group`}
            href="/carrinho"
            aria-label={
              bagCount > 0
                ? `Carrinho, ${bagCount} ${bagCount === 1 ? "item" : "itens"}`
                : "Carrinho"
            }
            title="Carrinho"
          >
            <span className="relative block">
              <IconShoppingCart
                stroke={1.75}
                className="size-5 shrink-0"
                aria-hidden="true"
              />
              {bagCount > 0 ? (
                <span
                  ref={badgeRef}
                  aria-hidden="true"
                  className={`absolute -top-2 -right-2.5 grid h-4.5 min-w-4.5 place-items-center rounded-full px-1 text-[0.55rem] leading-none tracking-normal ${
                    onThemedSurface
                      ? "bg-foreground text-background"
                      : "bg-media-foreground text-media-contrast"
                  }`}
                >
                  {bagCount > 9 ? "9+" : bagCount}
                </span>
              ) : null}
            </span>
            <span aria-hidden="true" className={tooltipClasses}>
              Carrinho
            </span>
          </Link>
        </nav>

        <div className="max-[1100px]:hidden">
          <ThemeToggle overShowcase={onThemedSurface} />
        </div>
      </div>

      <div
        className={`col-span-3 -mx-[clamp(16px,4vw,48px)] mt-2.5 ${
          searchOpen ? "max-[1100px]:hidden" : ""
        }`}
      >
        <OfferMarquee />
      </div>

      {menuOpen ? (
        <div
          id="mobile-menu"
          className="absolute inset-x-0 top-full hidden border-b border-border bg-background text-foreground shadow-[0_18px_40px_rgba(0,0,0,0.14)] max-[1100px]:block"
        >
          <nav
            className="flex flex-col px-[clamp(16px,4vw,48px)] pb-2"
            aria-label="Menu"
          >
            {mainNav.map((item) => (
              <Link
                key={item.label}
                className="flex min-h-12 items-center border-b border-border text-foreground/80 no-underline transition-colors duration-150 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground"
                href={item.href}
                onClick={() => setMenuOpen(false)}
              >
                {item.label}
              </Link>
            ))}
            <div className="flex min-h-12 items-center justify-between">
              <span className="text-foreground/60">Tema</span>
              <ThemeToggle overShowcase />
            </div>
          </nav>
        </div>
      ) : null}
    </header>
  );
}

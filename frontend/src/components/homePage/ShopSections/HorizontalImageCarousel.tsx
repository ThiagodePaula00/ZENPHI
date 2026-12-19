"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";

const AUTOPLAY_INTERVAL_MS = 5000;

type Banner = {
  id: string;
  desktop: string | null;
  mobile: string | null;
  alt: string;
};

// Fallback banners carry no template images: images come from the upload store.
const defaultBanners: Banner[] = [
  { id: "banner-1", desktop: null, mobile: null, alt: "Banner promocional 1" },
  { id: "banner-2", desktop: null, mobile: null, alt: "Banner promocional 2" },
  { id: "banner-3", desktop: null, mobile: null, alt: "Banner promocional 3" },
];

export type BannerInput = {
  id: string;
  desktopUrl: string;
  mobileUrl: string | null;
  alt: string;
};

export default function HorizontalImageCarousel({
  banners: configured,
}: {
  banners?: BannerInput[];
}) {
  const banners: Banner[] =
    configured && configured.length > 0
      ? configured.map((banner) => ({
          id: banner.id,
          desktop: banner.desktopUrl,
          mobile: banner.mobileUrl,
          alt: banner.alt || `Banner promocional`,
        }))
      : defaultBanners;
  const bannerCount = banners.length;
  const [activeIndex, setActiveIndex] = useState(0);
  const [transition, setTransition] = useState<{
    targetIndex: number;
    direction: -1 | 1;
    isAnimating: boolean;
  } | null>(null);
  const transitionRef = useRef(false);

  const moveTo = useCallback((targetIndex: number, direction: -1 | 1) => {
    if (transitionRef.current) return;

    transitionRef.current = true;
    setTransition({ targetIndex, direction, isAnimating: false });

    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        setTransition((current) =>
          current ? { ...current, isAnimating: true } : current,
        );
      });
    });
  }, []);

  const goToNext = useCallback(() => {
    const targetIndex = (activeIndex + 1) % bannerCount;
    moveTo(targetIndex, targetIndex === 0 ? 1 : -1);
  }, [activeIndex, bannerCount, moveTo]);

  const goToPrevious = useCallback(() => {
    const targetIndex = (activeIndex - 1 + bannerCount) % bannerCount;
    moveTo(targetIndex, targetIndex === bannerCount - 1 ? -1 : 1);
  }, [activeIndex, bannerCount, moveTo]);

  useEffect(() => {
    const intervalId = window.setInterval(goToNext, AUTOPLAY_INTERVAL_MS);

    return () => window.clearInterval(intervalId);
  }, [goToNext]);

  const handleTransitionEnd = (propertyName: string) => {
    if (propertyName !== "transform" || !transition?.isAnimating) return;

    setActiveIndex(transition.targetIndex);
    setTransition(null);
    transitionRef.current = false;
  };

  return (
    <section
      id="banner-carousel"
      className="relative -mx-[clamp(24px,8vw,153px)] w-[calc(100%+clamp(48px,16vw,306px))] overflow-hidden"
      aria-label="Carrossel de banners"
      aria-roledescription="carrossel"
    >
      <div className="relative aspect-780/347 w-full md:aspect-1920/267">
        {banners.map((banner, index) => {
          const isActive = index === activeIndex;
          const isIncoming = index === transition?.targetIndex;
          const shouldTransition =
            transition?.isAnimating && (isActive || isIncoming);
          const translate = isActive
            ? transition?.isAnimating
              ? transition.direction * 100
              : 0
            : isIncoming
              ? transition?.isAnimating
                ? 0
                : -transition.direction * 100
              : 100;

          return (
            <div
              key={banner.id}
              className={`absolute inset-0 ${
                shouldTransition
                  ? "transition-transform duration-700 ease-in-out motion-reduce:duration-[0.01ms]"
                  : ""
              }`}
              style={{
                transform: `translateX(${translate}%)`,
                visibility: isActive || isIncoming ? "visible" : "hidden",
              }}
              onTransitionEnd={(event) => {
                if (event.target === event.currentTarget) {
                  handleTransitionEnd(event.propertyName);
                }
              }}
            >
              {banner.desktop ? (
                <picture>
                  {banner.mobile ? (
                    <source media="(max-width: 767px)" srcSet={banner.mobile} />
                  ) : null}
                  <Image
                    src={banner.desktop}
                    alt={banner.alt || `Banner promocional ${index + 1}`}
                    fill
                    loading="eager"
                    sizes="100vw"
                    className="object-cover"
                  />
                </picture>
              ) : (
                <div className="grid h-full place-items-center bg-linear-to-r from-foreground via-foreground/85 to-foreground/60 text-media-foreground">
                  <span className="text-[0.68rem] uppercase tracking-[0.18em]">
                    {banner.alt || `Banner promocional ${index + 1}`}
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <button
        data-no-spring
        type="button"
        aria-label="Banner anterior"
        onClick={goToPrevious}
        className="absolute top-1/2 left-3 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-background/70 text-2xl leading-none text-foreground transition-colors hover:bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground sm:left-6"
      >
        <span data-navigation-arrow="backward" aria-hidden="true">
          {"<"}
        </span>
      </button>
      <button
        data-no-spring
        type="button"
        aria-label="Próximo banner"
        onClick={goToNext}
        className="absolute top-1/2 right-3 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-background/70 text-2xl leading-none text-foreground transition-colors hover:bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground sm:right-6"
      >
        <span data-navigation-arrow="forward" aria-hidden="true">
          {">"}
        </span>
      </button>
    </section>
  );
}

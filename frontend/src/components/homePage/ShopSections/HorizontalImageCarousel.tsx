"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";

const AUTOPLAY_INTERVAL_MS = 5000;

const banners = [
  {
    desktop: "/images/ImageSections/horizontalSection1.jpg",
    mobile: "/images/ImageSections/horizontalSectionMobile1.jpg",
  },
  {
    desktop: "/images/ImageSections/horizontalSection2.jpg",
    mobile: "/images/ImageSections/horizontalSectionMobile2.jpg",
  },
  {
    desktop: "/images/ImageSections/horizontalSection3.jpg",
    mobile: "/images/ImageSections/horizontalSectionMobile3.jpg",
  },
];

export default function HorizontalImageCarousel() {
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
    const targetIndex = (activeIndex + 1) % banners.length;
    moveTo(targetIndex, targetIndex === 0 ? 1 : -1);
  }, [activeIndex, moveTo]);

  const goToPrevious = useCallback(() => {
    const targetIndex = (activeIndex - 1 + banners.length) % banners.length;
    moveTo(targetIndex, targetIndex === banners.length - 1 ? -1 : 1);
  }, [activeIndex, moveTo]);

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
              key={banner.desktop}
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
              <picture>
                <source media="(max-width: 767px)" srcSet={banner.mobile} />
                <Image
                  src={banner.desktop}
                  alt={`Banner promocional ${index + 1}`}
                  fill
                  loading="eager"
                  sizes="100vw"
                  className="object-cover"
                />
              </picture>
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

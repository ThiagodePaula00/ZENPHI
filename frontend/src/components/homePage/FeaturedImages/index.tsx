"use client";

import Image from "next/image";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";

const AUTOPLAY_MS = 6000;

type HeroSlide = {
  id: string;
  src: string | null;
  alt: string;
  title: string;
};

// Fallback slides carry no template images: configured images live in the
// upload store, and a fresh install shows a neutral gradient instead.
const defaultSlides: HeroSlide[] = [
  { id: "slide-1", src: null, alt: "", title: "Título 1" },
  { id: "slide-2", src: null, alt: "", title: "Título 2" },
  { id: "slide-3", src: null, alt: "", title: "Título 3" },
  { id: "slide-4", src: null, alt: "", title: "Título 4" },
  { id: "slide-5", src: null, alt: "", title: "Título 5" },
];

export type HeroSlideInput = {
  id: string;
  imageUrl: string;
  title: string;
  alt: string;
};

export default function FeaturedImages({
  slides: configured,
}: {
  slides?: HeroSlideInput[];
}) {
  const slides =
    configured && configured.length > 0
      ? configured.map((slide) => ({
          id: slide.id,
          src: slide.imageUrl,
          alt: slide.alt,
          title: slide.title,
        }))
      : defaultSlides;
  const slideCount = slides.length;
  const sectionRef = useRef<HTMLElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [previousIndex, setPreviousIndex] = useState<number | null>(null);
  const activeIndexRef = useRef(activeIndex);
  const activeSlide = slides[activeIndex];
  const nextIndex = (activeIndex + 1) % slides.length;
  const visibleIndices = new Set([activeIndex, previousIndex, nextIndex]);

  const goTo = useCallback(
    (index: number) => {
      const next = (index + slideCount) % slideCount;
      const previous = activeIndexRef.current;

      if (next === previous) return;

      activeIndexRef.current = next;
      setPreviousIndex(previous);
      setActiveIndex(next);
    },
    [slideCount],
  );

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;

    let isVisible = false;
    const observer = new IntersectionObserver(
      ([entry]) => {
        isVisible = entry.isIntersecting;
      },
      { threshold: 0.1 },
    );

    const onKeyDown = (event: KeyboardEvent) => {
      if (
        !isVisible ||
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        (event.target instanceof HTMLElement && event.target.isContentEditable) ||
        (event.target instanceof Element &&
          event.target.closest("input, textarea, select"))
      ) {
        return;
      }

      if (event.key === "ArrowLeft") {
        event.preventDefault();
        goTo(activeIndexRef.current - 1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        goTo(activeIndexRef.current + 1);
      }
    };

    observer.observe(section);
    window.addEventListener("keydown", onKeyDown);

    return () => {
      observer.disconnect();
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [goTo]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      goTo(activeIndexRef.current + 1);
    }, AUTOPLAY_MS);

    return () => window.clearTimeout(timer);
  }, [activeIndex, goTo]);

  return (
    <section
      ref={sectionRef}
      id="featured-images"
      className="relative isolate flex min-h-svh flex-col justify-end overflow-hidden bg-background text-media-foreground"
      aria-label="Imagens em destaque"
      aria-roledescription="carrossel"
    >
      <div className="absolute inset-0">
        {slides.map((slide, index) =>
          visibleIndices.has(index) ? (
            slide.src ? (
              <Image
                key={slide.id}
                className={`object-cover object-center transition-opacity duration-700 ${
                  index === activeIndex ? "opacity-100" : "opacity-0"
                }`}
                src={slide.src}
                alt={slide.alt}
                fill
                preload={index === 0 && activeIndex === 0}
                loading={
                  index === 0 && activeIndex === 0
                    ? undefined
                    : index === activeIndex || index === nextIndex
                      ? "eager"
                      : "lazy"
                }
                sizes="100vw"
              />
            ) : (
              <div
                key={slide.id}
                aria-hidden="true"
                className={`absolute inset-0 bg-linear-to-br from-foreground via-foreground/85 to-foreground/60 transition-opacity duration-700 ${
                  index === activeIndex ? "opacity-100" : "opacity-0"
                }`}
              />
            )
          ) : null,
        )}
      </div>

      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-[22%] bg-linear-to-b from-scrim/60 to-transparent"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[60%] bg-linear-to-t from-scrim/85 via-scrim/25 to-transparent"
        aria-hidden="true"
      />

      <button
        className="absolute left-[clamp(8px,1.6vw,20px)] top-1/2 z-10 grid size-11 -translate-y-1/2 place-items-center rounded-full border border-media-foreground/35 bg-scrim/25 p-0 text-2xl leading-none text-media-foreground/85 backdrop-blur-sm transition-colors duration-150 hover:bg-scrim/40 hover:text-media-foreground max-[860px]:left-2 max-[860px]:size-8.5 max-[860px]:text-xl"
        data-no-spring
        type="button"
        aria-label="Imagem anterior"
        onClick={() => goTo(activeIndex - 1)}
      >
        <span data-navigation-arrow="backward" aria-hidden="true">
          &lt;
        </span>
      </button>
      <button
        className="absolute right-[clamp(8px,1.6vw,20px)] top-1/2 z-10 grid size-11 -translate-y-1/2 place-items-center rounded-full border border-media-foreground/35 bg-scrim/25 p-0 text-2xl leading-none text-media-foreground/85 backdrop-blur-sm transition-colors duration-150 hover:bg-scrim/40 hover:text-media-foreground max-[860px]:right-2 max-[860px]:size-8.5 max-[860px]:text-xl"
        data-no-spring
        type="button"
        aria-label="Próxima imagem"
        onClick={() => goTo(activeIndex + 1)}
      >
        <span data-navigation-arrow="forward" aria-hidden="true">
          &gt;
        </span>
      </button>

      <div
        className="relative z-10 flex w-full flex-row items-center justify-between gap-3 px-[clamp(24px,6vw,72px)] pb-24 min-[861px]:absolute min-[861px]:inset-x-0 min-[861px]:bottom-[clamp(30px,4vw,44px)] min-[861px]:gap-5.5 min-[861px]:pr-[100px] min-[861px]:pb-0"
        aria-live="polite"
      >
        <h1 className="min-w-0 flex-1 text-[clamp(1.25rem,2.6vw,2.2rem)] font-normal leading-[1.2] tracking-[-0.015em] min-[861px]:text-[clamp(1.45rem,2.6vw,2.2rem)]">
          <span className="rise-mask">
            <span
              className="rise-in block"
              style={{ "--rise-distance": "100%", "--rise-delay": "0.2s" } as CSSProperties}
            >
              {activeSlide.title}
            </span>
          </span>
        </h1>
        <a
          data-press-feedback
          className="rise-in inline-flex min-h-10 w-fit shrink-0 items-center justify-center rounded-sm border border-media-foreground px-4 text-[0.58rem] uppercase tracking-[0.14em] text-media-foreground no-underline transition-colors duration-200 hover:bg-media-foreground hover:text-media-contrast focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-media-foreground min-[861px]:min-h-11.5 min-[861px]:px-8.5 min-[861px]:text-[0.68rem] min-[861px]:tracking-[0.18em]"
          href="#queridinhos-title"
          style={{ "--rise-delay": "0.5s" } as CSSProperties}
        >
          Explorar
        </a>
      </div>

      <div className="absolute bottom-[clamp(34px,4vw,46px)] left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 max-[860px]:bottom-7">
        {slides.map((slide, index) => (
          <button
            data-no-spring
            key={slide.id}
            className={`rise-in size-2 cursor-pointer rounded-full border-0 p-0 transition-colors duration-200 hover:bg-media-foreground/70 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-media-foreground ${
              index === activeIndex
                ? "bg-media-foreground"
                : "bg-media-foreground/40"
            }`}
            type="button"
            aria-label={`Ir para a imagem ${index + 1}`}
            aria-current={index === activeIndex}
            onClick={() => goTo(index)}
            style={{ "--rise-delay": "0.6s" } as CSSProperties}
          />
        ))}
      </div>
    </section>
  );
}

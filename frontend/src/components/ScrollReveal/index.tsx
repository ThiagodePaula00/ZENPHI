"use client";

import { useEffect } from "react";

const REVEAL_TARGETS =
  "main :is(h1, h2, h3, p, a, button, hr, img, figcaption, li)";
const EXCLUDED_SECTIONS =
  "#featured-images, #lancamentos, #banner-carousel";

export default function ScrollReveal() {
  useEffect(() => {
    if (
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      !("IntersectionObserver" in window)
    ) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;

          entry.target.classList.add("scroll-reveal-visible");
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -5% 0px" },
    );

    document.querySelectorAll<HTMLElement>(REVEAL_TARGETS).forEach((element) => {
      if (element.closest(`${EXCLUDED_SECTIONS}, [data-no-reveal]`)) return;

      element.classList.add("scroll-reveal");
      observer.observe(element);
    });

    return () => observer.disconnect();
  }, []);

  return null;
}

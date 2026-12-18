"use client";

import { IconMoon, IconSun } from "@tabler/icons-react";
import type { MouseEvent } from "react";

const STORAGE_KEY = "zenphi-theme";

type ThemeToggleProps = {
  overShowcase?: boolean;
};

export default function ThemeToggle({ overShowcase = false }: ThemeToggleProps) {
  function toggleTheme(event: MouseEvent<HTMLButtonElement>) {
    const root = document.documentElement;
    const isDark = !root.classList.contains("dark");
    const updateTheme = () => {
      root.classList.toggle("dark", isDark);

      try {
        window.localStorage.setItem(STORAGE_KEY, isDark ? "dark" : "light");
      } catch {
        // Storage may be unavailable; the theme still changes for this session.
      }
    };

    const viewTransitionDocument = document as Document & {
      startViewTransition?: (callback: () => void) => { finished: Promise<void> };
    };
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (!viewTransitionDocument.startViewTransition || reducedMotion) {
      updateTheme();
      return;
    }

    const bounds = event.currentTarget.getBoundingClientRect();
    root.style.setProperty("--theme-origin-x", `${bounds.left + bounds.width / 2}px`);
    root.style.setProperty("--theme-origin-y", `${bounds.top + bounds.height / 2}px`);

    const transition = viewTransitionDocument.startViewTransition(updateTheme);
    const clearOrigin = () => {
      root.style.removeProperty("--theme-origin-x");
      root.style.removeProperty("--theme-origin-y");
    };
    void transition.finished.then(clearOrigin, clearOrigin);
  }

  const tone = overShowcase
    ? {
        base: "text-foreground/70 hover:text-foreground focus-visible:outline-foreground",
        tooltip: "bg-foreground text-background",
      }
    : {
        base: "text-media-foreground/80 hover:text-media-foreground focus-visible:outline-media-foreground",
        tooltip: "bg-scrim/85 text-media-foreground",
      };

  return (
    <button
      data-no-spring
      className={`group relative inline-flex cursor-pointer items-center justify-center border-0 bg-none p-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-4 ${tone.base}`}
      type="button"
      onClick={toggleTheme}
      aria-label="Alternar tema claro e escuro"
    >
      <IconMoon
        className="size-5 shrink-0 dark:hidden"
        stroke={1.75}
        aria-hidden="true"
      />
      <IconSun
        className="hidden size-5 shrink-0 dark:block"
        stroke={1.75}
        aria-hidden="true"
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute top-full right-0 mt-2 rounded px-2 py-1 text-[0.6rem] tracking-[0.12em] opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100 ${tone.tooltip}`}
      >
        TEMA
      </span>
    </button>
  );
}

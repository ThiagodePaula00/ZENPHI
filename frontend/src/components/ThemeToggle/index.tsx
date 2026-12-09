"use client";

import { IconMoon, IconSun } from "@tabler/icons-react";

const STORAGE_KEY = "zenphi-theme";

type ThemeToggleProps = {
  overShowcase?: boolean;
};

export default function ThemeToggle({ overShowcase = false }: ThemeToggleProps) {
  function toggleTheme() {
    const isDark = document.documentElement.classList.toggle("dark");

    try {
      window.localStorage.setItem(STORAGE_KEY, isDark ? "dark" : "light");
    } catch {
      // Storage may be unavailable; the theme still changes for this session.
    }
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
        className={`pointer-events-none absolute top-full left-1/2 mt-2 -translate-x-1/2 rounded px-2 py-1 text-[0.6rem] tracking-[0.12em] opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100 ${tone.tooltip}`}
      >
        TEMA
      </span>
    </button>
  );
}

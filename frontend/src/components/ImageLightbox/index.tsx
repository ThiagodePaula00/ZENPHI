"use client";

import { IconChevronLeft, IconChevronRight, IconX } from "@tabler/icons-react";
import { useEffect } from "react";

import AnimatedDialog from "../AnimatedDialog";

export type LightboxView = {
  urls: string[];
  index: number;
  label: string;
};

export default function ImageLightbox({
  view,
  onClose,
  onIndexChange,
}: {
  view: LightboxView | null;
  onClose: () => void;
  onIndexChange: (index: number) => void;
}) {
  const count = view?.urls.length ?? 0;

  useEffect(() => {
    if (!view) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (count < 2) return;
      if (event.key === "ArrowLeft") {
        onIndexChange((view.index - 1 + count) % count);
      }
      if (event.key === "ArrowRight") {
        onIndexChange((view.index + 1) % count);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [view, count, onClose, onIndexChange]);

  if (!view || count === 0) {
    return (
      <AnimatedDialog
        open={false}
        overlayClassName="fixed inset-0 z-[70] flex flex-col bg-background/95 backdrop-blur-sm"
        panelClassName="flex min-h-0 flex-1 flex-col"
      >
        {null}
      </AnimatedDialog>
    );
  }

  const current = Math.min(Math.max(view.index, 0), count - 1);
  const url = view.urls[current]!;

  function step(direction: -1 | 1) {
    onIndexChange((current + direction + count) % count);
  }

  return (
    <AnimatedDialog
      open
      onClose={onClose}
      overlayClassName="fixed inset-0 z-[70] flex flex-col bg-background/95 backdrop-blur-sm"
      panelClassName="flex min-h-0 flex-1 flex-col"
      ariaLabel={`${view.label} ampliada`}
    >
      <div className="flex items-center justify-between gap-3 px-5 py-4">
        <span className="text-[0.6rem] uppercase tracking-[0.16em] text-foreground-muted">
          {view.label} · {current + 1} / {count}
        </span>
        <button
          type="button"
          className="flex min-h-9 cursor-pointer items-center gap-2 rounded-full border border-border px-4 text-[0.58rem] uppercase tracking-[0.14em] transition-colors hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          onClick={onClose}
          aria-label="Fechar foto ampliada"
        >
          <IconX className="size-4" stroke={1.75} aria-hidden="true" />
          Fechar
        </button>
      </div>

      <div className="flex min-h-0 flex-1 items-center justify-center gap-2 px-3 sm:gap-4 sm:px-6">
        {count > 1 ? (
          <button
            type="button"
            className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full border border-border transition-colors hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            onClick={() => step(-1)}
            aria-label="Foto anterior"
          >
            <IconChevronLeft className="size-4" stroke={1.75} aria-hidden="true" />
          </button>
        ) : null}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={url}
          alt={`${view.label} ${current + 1} ampliada`}
          className="max-h-full min-w-0 max-w-full object-contain"
        />
        {count > 1 ? (
          <button
            type="button"
            className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full border border-border transition-colors hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            onClick={() => step(1)}
            aria-label="Próxima foto"
          >
            <IconChevronRight className="size-4" stroke={1.75} aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {count > 1 ? (
        <div className="flex justify-center gap-2 overflow-x-auto px-5 pt-3 pb-6">
          {view.urls.map((thumb, index) => (
            <button
              key={`${thumb}-${index}`}
              type="button"
              aria-label={`Ver foto ${index + 1}`}
              aria-current={index === current}
              className={`relative size-14 shrink-0 cursor-pointer overflow-hidden rounded-sm border ${
                index === current ? "border-foreground" : "border-border"
              }`}
              onClick={() => onIndexChange(index)}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumb} alt={`${view.label} ${index + 1} de ${count}`} className="size-full object-cover" />
            </button>
          ))}
        </div>
      ) : (
        <div className="pb-4" />
      )}
    </AnimatedDialog>
  );
}

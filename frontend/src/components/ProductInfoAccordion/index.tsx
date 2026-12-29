"use client";

import { useId, useState, type ReactNode } from "react";

export type ProductInfoItem = {
  title: string;
  content: ReactNode;
};

export default function ProductInfoAccordion({
  items,
}: {
  items: ProductInfoItem[];
}) {
  const baseId = useId();
  const [openItems, setOpenItems] = useState<Set<number>>(() => new Set());

  const toggle = (index: number) => {
    setOpenItems((current) => {
      const next = new Set(current);

      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }

      return next;
    });
  };

  return (
    <div className="mt-8 border-y border-border">
      {items.map((item, index) => {
        const isOpen = openItems.has(index);
        const panelId = `${baseId}-panel-${index}`;
        const buttonId = `${baseId}-button-${index}`;

        return (
          <div
            key={item.title}
            className="border-b border-border py-3 last:border-b-0"
          >
            <h2>
              <button
                id={buttonId}
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => toggle(index)}
                className="flex w-full cursor-pointer items-center justify-between gap-4 text-left text-[0.62rem] uppercase tracking-[0.16em] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
              >
                <span>{item.title}</span>
                <span
                  className={`shrink-0 text-base leading-none transition-transform duration-300 ease-out ${
                    isOpen ? "rotate-45" : ""
                  }`}
                  aria-hidden="true"
                >
                  +
                </span>
              </button>
            </h2>
            <div
              id={panelId}
              role="region"
              aria-labelledby={buttonId}
              inert={!isOpen}
              className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${
                isOpen
                  ? "grid-rows-[1fr] opacity-100"
                  : "grid-rows-[0fr] opacity-0"
              }`}
            >
              <div className="min-h-0 overflow-hidden">
                <p className="mt-2 text-sm leading-relaxed text-foreground-muted">
                  {item.content}
                </p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

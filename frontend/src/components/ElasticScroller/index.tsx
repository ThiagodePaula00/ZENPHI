"use client";

import { useRef, type MouseEvent, type PointerEvent, type ReactNode } from "react";

type ElasticScrollerProps = {
  children: ReactNode;
  className?: string;
};

type DragState = {
  pointerId: number;
  startX: number;
  startScrollLeft: number;
  dragging: boolean;
};

export default function ElasticScroller({ children, className = "" }: ElasticScrollerProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const suppressClickRef = useRef(false);

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const scroller = scrollerRef.current;
    if (
      !event.isPrimary ||
      event.pointerType !== "mouse" ||
      event.button !== 0 ||
      !scroller ||
      scroller.scrollWidth <= scroller.clientWidth + 1 ||
      (event.target instanceof Element &&
        event.target.closest("button, input, select, textarea"))
    ) {
      return;
    }

    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startScrollLeft: event.currentTarget.scrollLeft,
      dragging: false,
    };
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const scroller = scrollerRef.current;
    if (!drag || !scroller || drag.pointerId !== event.pointerId) return;

    const distance = drag.startX - event.clientX;
    if (!drag.dragging && Math.abs(distance) < 5) return;
    if (!drag.dragging) {
      drag.dragging = true;
      suppressClickRef.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }

    event.preventDefault();
    const maxScroll = scroller.scrollWidth - scroller.clientWidth;
    const requestedScroll = drag.startScrollLeft + distance;
    const boundedScroll = Math.max(0, Math.min(maxScroll, requestedScroll));
    const overflow = requestedScroll - boundedScroll;
    scroller.scrollLeft = boundedScroll;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const resistance = reducedMotion
      ? 0
      : Math.max(-18, Math.min(18, overflow * 0.22));
    scroller.style.translate = `${-resistance}px 0`;
  };

  const releaseDrag = (pointerId: number) => {
    const drag = dragRef.current;
    const scroller = scrollerRef.current;
    if (!drag || drag.pointerId !== pointerId) return;
    dragRef.current = null;

    if (!scroller) return;
    if (!drag.dragging || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      scroller.style.removeProperty("translate");
      return;
    }

    const currentTranslate = getComputedStyle(scroller).translate;
    const animation = scroller.animate(
      [{ translate: currentTranslate }, { translate: "0px 0px" }],
      { duration: 520, easing: "cubic-bezier(0.2, 1.45, 0.4, 1)" },
    );
    void animation.finished.then(
      () => scroller.style.removeProperty("translate"),
      () => {},
    );
    window.setTimeout(() => {
      suppressClickRef.current = false;
    }, 0);
  };

  const handleClickCapture = (event: MouseEvent<HTMLDivElement>) => {
    if (!suppressClickRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    suppressClickRef.current = false;
  };

  return (
    <div
      ref={scrollerRef}
      className={`touch-auto overflow-x-auto overscroll-x-contain ${className}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(event) => releaseDrag(event.pointerId)}
      onPointerCancel={(event) => releaseDrag(event.pointerId)}
      onLostPointerCapture={(event) => releaseDrag(event.pointerId)}
      onClickCapture={handleClickCapture}
    >
      {children}
    </div>
  );
}

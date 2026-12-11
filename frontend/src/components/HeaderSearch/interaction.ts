export type Point = { x: number; y: number };

export function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Center of `el` in viewport coordinates, based on its offset inside `panel`.
 * The panel is measured with getBoundingClientRect so transforms such as
 * translateY(-50%) count, while the child offset stays free of the panel
 * scaleX transform.
 */
export function centerInPanel(el: HTMLElement, panel: HTMLElement): Point {
  const base = panel.getBoundingClientRect();

  return {
    x: base.left + el.offsetLeft + el.offsetWidth / 2,
    y: base.top + el.offsetTop + el.offsetHeight / 2,
  };
}

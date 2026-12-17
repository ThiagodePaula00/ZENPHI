type Listener = () => void;

const listeners = new Set<Listener>();

let count = 0;

export function getBagCount() {
  return count;
}

export function setBagCount(next: number) {
  const value = Number.isFinite(next) && next > 0 ? Math.floor(next) : 0;

  if (value === count) return;

  count = value;
  listeners.forEach((listener) => listener());
}

export function subscribeBag(listener: Listener) {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

export function getBagTarget() {
  const targets = Array.from(
    document.querySelectorAll<HTMLElement>("[data-bag-target]"),
  );

  return targets.find((target) => target.getBoundingClientRect().width > 0) ?? null;
}

function getTarget(selector: string) {
  const targets = Array.from(
    document.querySelectorAll<HTMLElement>(selector),
  );

  return targets.find((target) => target.getBoundingClientRect().width > 0) ?? null;
}

/** Animates a copy of the product image to a target in the header. */
export function flyToTarget(
  source: Element | null,
  imageUrl: string | null,
  targetSelector: string,
) {
  if (!source || !imageUrl) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const target = getTarget(targetSelector);
  if (!target) return;

  const rect = source.getBoundingClientRect();
  const targetRect = target.getBoundingClientRect();
  const w = rect.width;
  const h = rect.height;

  if (!w || !h) return;

  const endCx = targetRect.left + targetRect.width / 2;
  const endCy = targetRect.top + targetRect.height / 2;
  const ex = endCx - w / 2 - rect.left;
  const ey = endCy - h / 2 - rect.top;
  const finalScale = Math.max(
    0.04,
    (Math.min(targetRect.width, targetRect.height) * 0.9) / Math.max(w, h),
  );
  const cpX = 0.62 * ex;
  const cpY = Math.max(0, Math.min(rect.top, endCy - h / 2) - 0.12 * h) - rect.top;

  const fly = document.createElement("img");
  fly.src = imageUrl;
  fly.alt = "";
  fly.setAttribute("aria-hidden", "true");
  Object.assign(fly.style, {
    position: "fixed",
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${w}px`,
    height: `${h}px`,
    objectFit: "contain",
    zIndex: "1000",
    pointerEvents: "none",
    transformOrigin: "center",
    willChange: "transform",
    filter: "drop-shadow(0 10px 14px rgba(0, 0, 0, 0.18))",
  });
  document.body.appendChild(fly);

  const bezier = (from: number, control: number, to: number, t: number) => {
    const rest = 1 - t;

    return rest * rest * from + 2 * rest * t * control + t * t * to;
  };

  const frames: Keyframe[] = [];

  for (let step = 0; step < 25; step++) {
    const t = step / 24;
    const scale =
      t < 0.12
        ? 1 + 0.06 * Math.sin((t / 0.12) * (Math.PI / 2))
        : 1.06 - (1.06 - finalScale) * Math.pow((t - 0.12) / 0.88, 0.55);

    frames.push({
      transform: `translate(${bezier(0, cpX, ex, t)}px, ${bezier(
        0,
        cpY,
        ey,
        t,
      )}px) scale(${scale}) rotate(${-14 * Math.sin(Math.PI * t)}deg)`,
      opacity: t > 0.9 ? 1 - ((t - 0.9) / 0.1) * 0.6 : 1,
      offset: t,
    });
  }

  fly
    .animate(frames, {
      duration: 950,
      easing: "cubic-bezier(0.45, 0, 0.25, 1)",
      fill: "forwards",
    })
    .finished.then(
      () => fly.remove(),
      () => fly.remove(),
    );
}

/** Animates a copy of the product image to the cart icon. */
export function flyToBag(source: Element | null, imageUrl: string | null) {
  flyToTarget(source, imageUrl, "[data-bag-target]");
}

/** Animates a copy of the product image to the favorites icon. */
export function flyToFavorites(source: Element | null, imageUrl: string | null) {
  flyToTarget(source, imageUrl, "[data-favorites-target]");
}

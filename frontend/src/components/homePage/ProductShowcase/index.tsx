"use client";

import { IconArrowDown, IconArrowUpRight, IconX } from "@tabler/icons-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { ApiError, apiFetch, useAuth } from "../../../lib/auth";
import { flyToBag, setBagCount } from "../../../lib/bag";
import { notifyError } from "../../../lib/toast";

export type ShowcaseProduct = {
  id: string;
  slug: string;
  name: string;
  image: string | null;
  href: string;
  hasStock: boolean;
  variantId: string | null;
};

type ProductShowcaseProps = {
  products: ShowcaseProduct[];
};

const BASE_SCALE = 0.97;

type Anim = {
  base: number;
  autoW: number;
  fling: number;
  flingActive: boolean;
  dragging: boolean;
  suppress: boolean;
  lastDragEnd: number;
  d: number;
  dFrom: number;
  dTo: number;
  dStart: number | null;
  dDur: number;
  visible: boolean;
};

type Geo = {
  w: number;
  h: number;
  size: number;
  r: number;
  drop: number;
  cy: number;
  phone: boolean;
};

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export default function ProductShowcase({ products }: ProductShowcaseProps) {
  const stepAngle = (Math.PI * 2) / products.length;
  const angularSpeed = stepAngle / 4.2;

  const stageRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<(HTMLDivElement | null)[]>([]);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const addedTimerRef = useRef<number | null>(null);
  const router = useRouter();
  const pathname = usePathname();
  const { status } = useAuth();

  const [front, setFront] = useState(0);
  const [hovered, setHovered] = useState<number | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [added, setAdded] = useState(false);
  const [busy, setBusy] = useState(false);

  const openRef = useRef<number | null>(null);
  const anim = useRef<Anim>({
    base: 0,
    autoW: 1,
    fling: 0,
    flingActive: false,
    dragging: false,
    suppress: false,
    lastDragEnd: 0,
    d: 0,
    dFrom: 0,
    dTo: 0,
    dStart: null,
    dDur: 560,
    visible: true,
  });
  const geo = useRef<Geo>({
    w: 0,
    h: 0,
    size: 0,
    r: 0,
    drop: 0,
    cy: 0,
    phone: false,
  });

  const displayed = open !== null ? open : (hovered ?? front);
  const openProductIndex = open ?? displayed;
  const openProduct = products[openProductIndex];

  const openDetail = useCallback((index: number) => {
    if (openRef.current !== null) return;
    openRef.current = index;
    setOpen(index);
    setHovered(null);
    setAdded(false);
    const a = anim.current;
    a.dFrom = a.d;
    a.dTo = 1;
    a.dDur = prefersReducedMotion() ? 1 : 560;
    a.dStart = performance.now();
  }, []);

  const closeDetail = useCallback(() => {
    if (openRef.current === null) return;
    const a = anim.current;
    if (a.dStart !== null && a.dTo === 0) return;
    a.dFrom = a.d;
    a.dTo = 0;
    a.dDur = prefersReducedMotion() ? 1 : 560;
    a.dStart = performance.now();
    setOpen(null);
  }, []);

  const addToCart = useCallback(async () => {
    if (busy || !openProduct) return;

    if (status !== "authenticated") {
      router.push(`/entrar?next=${encodeURIComponent(pathname)}`);
      return;
    }

    if (!openProduct.hasStock || !openProduct.variantId) return;

    setBusy(true);

    try {
      const cart = await apiFetch<{ itemCount: number }>("/cart/items", {
        method: "POST",
        body: { variantId: openProduct.variantId, quantity: 1 },
      });

      setBagCount(cart.itemCount);
      setAdded(true);

      if (addedTimerRef.current) window.clearTimeout(addedTimerRef.current);
      addedTimerRef.current = window.setTimeout(() => setAdded(false), 1800);

      flyToBag(itemRefs.current[openProductIndex] ?? null, openProduct.image);
    } catch (caught) {
      notifyError(
        caught instanceof ApiError
          ? caught.message
          : "Não foi possível adicionar ao carrinho.",
      );
    } finally {
      setBusy(false);
    }
  }, [busy, openProduct, openProductIndex, pathname, router, status]);

  useEffect(() => {
    return () => {
      if (addedTimerRef.current) window.clearTimeout(addedTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const a = anim.current;
    const reduce = prefersReducedMotion();

    const updateGeo = () => {
      const w = stage.clientWidth;
      const h = stage.clientHeight;
      const phone = w < 820;
      const size = phone
        ? Math.min(w * 0.86, h * 0.46)
        : Math.min(w * 0.36, h * 0.62, 520);
      const r = phone ? size * 0.8 : Math.min(w * 0.285, h * 0.5, 470);
      const drop = phone ? size * 0.16 : Math.min(h * 0.12, 110);
      const cy = phone ? h * 0.44 : h * 0.46;

      geo.current = { w, h, size, r, drop, cy, phone };

      itemRefs.current.forEach((item) => {
        if (!item) return;
        item.style.width = `${size}px`;
        item.style.height = `${size}px`;
        item.style.marginLeft = `${-size / 2}px`;
        item.style.marginTop = `${-size / 2}px`;
      });
    };

    updateGeo();

    const resizeObserver = new ResizeObserver(updateGeo);
    resizeObserver.observe(stage);

    let lastFront = -1;
    let last = performance.now();
    let frameId = 0;

    const render = () => {
      const g = geo.current;
      if (!g.w || !g.h) return;

      const { w, h, size, r, drop, cy, phone } = g;
      const poses: { x: number; y: number; s: number; rot: number; k: number }[] =
        [];
      let frontIndex = 0;
      let maxCos = -2;

      for (let i = 0; i < products.length; i++) {
        const theta = a.base + i * stepAngle;
        const cos = Math.cos(theta);
        const sin = Math.sin(theta);
        const k = (1 + cos) / 2;

        poses.push({
          x: r * sin,
          y: cy - h / 2 + (1 - k) * drop,
          s: BASE_SCALE * (0.72 + 0.28 * k),
          rot: 9 * sin,
          k,
        });

        if (cos > maxCos) {
          maxCos = cos;
          frontIndex = i;
        }
      }

      if (frontIndex !== lastFront) {
        lastFront = frontIndex;
        setFront(frontIndex);
      }

      const openIndex = openRef.current;
      const d = a.d;
      const chosenX = openIndex !== null ? poses[openIndex].x : 0;
      const targetX = phone ? 0 : -w * 0.18;
      const targetY = phone ? -h * 0.06 : h * 0.01;
      const targetScale = phone ? 0.98 : 1.12;

      for (let i = 0; i < products.length; i++) {
        const pose = poses[i];
        let x = pose.x;
        let y = pose.y;
        let scale = pose.s;
        let rotation = pose.rot;
        let opacity = 1;
        let z = Math.round(pose.k * 100) + 1;

        if (openIndex !== null && d > 0) {
          if (i === openIndex) {
            x += (targetX - x) * d;
            y += (targetY - y) * d;
            scale += (targetScale - scale) * d;
            rotation *= 1 - d;
            z = 300;
          } else {
            const dir = pose.x - chosenX >= 0 ? 1 : -1;
            x += w * 0.18 * d * dir;
            scale *= 1 - 0.45 * d;
            opacity *= Math.max(0, 1 - 1.4 * d);
          }
        }

        const item = itemRefs.current[i];
        if (!item) continue;

        item.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${scale}) rotate(${rotation}deg)`;
        item.style.opacity = `${opacity}`;
        item.style.zIndex = `${z}`;
        item.style.pointerEvents =
          openIndex === null
            ? opacity < 0.05
              ? "none"
              : "auto"
            : i === openIndex
              ? "auto"
              : "none";
      }

      const closeButton = closeRef.current;
      if (closeButton) {
        if (openIndex !== null && d > 0) {
          const pose = poses[openIndex];
          let x = pose.x;
          let y = pose.y;
          let scale = pose.s;

          x += (targetX - x) * d;
          y += (targetY - y) * d;
          scale += (targetScale - scale) * d;

          const buttonX = x + (size * scale) / 2 - 26;
          const buttonY = y - (size * scale) / 2 + 26;

          closeButton.style.transform = `translate(calc(${buttonX}px - 50%), calc(${buttonY}px - 50%))`;
          closeButton.style.opacity = `${Math.max(0, (d - 0.4) / 0.6)}`;
        } else {
          closeButton.style.opacity = "0";
        }
      }
    };

    const frame = (now: number) => {
      const dt = Math.min(50, now - last);
      last = now;

      if (a.visible && !document.hidden) {
        if (openRef.current === null && !a.dragging) {
          if (!reduce) {
            a.base += angularSpeed * (dt / 1000) * a.autoW;
          }

          if (a.flingActive) {
            a.base += a.fling * (dt / 16.7);
            a.fling *= Math.pow(0.92, dt / 16.7);

            if (Math.abs(a.fling) < 0.0005) {
              a.fling = 0;
              a.flingActive = false;
            }
          }

          if (a.autoW < 1) {
            a.autoW = Math.min(1, a.autoW + 0.8 * (dt / 1000));
          }
        }

        if (a.dStart !== null) {
          const t = Math.min(1, (now - a.dStart) / a.dDur);
          const eased =
            t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

          a.d = a.dFrom + (a.dTo - a.dFrom) * eased;

          if (t >= 1) {
            a.d = a.dTo;
            a.dStart = null;

            if (a.dTo === 0) {
              openRef.current = null;
            }
          }
        }
      }

      render();
      frameId = window.requestAnimationFrame(frame);
    };

    frameId = window.requestAnimationFrame(frame);

    const visibilityObserver = new IntersectionObserver(
      ([entry]) => {
        a.visible = entry.isIntersecting;
        last = performance.now();
      },
      { threshold: 0 },
    );
    visibilityObserver.observe(stage);

    let drag: {
      id: number;
      lastX: number;
      lastT: number;
      moved: number;
      v: number;
      active: boolean;
    } | null = null;

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      if (openRef.current !== null) return;

      const target = event.target as Element | null;

      if (target?.closest("[data-no-drag]")) return;

      a.suppress = false;
      drag = {
        id: event.pointerId,
        lastX: event.clientX,
        lastT: performance.now(),
        moved: 0,
        v: 0,
        active: false,
      };
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.id) return;

      const now = performance.now();
      const dt = Math.max(1, now - drag.lastT);
      drag.lastT = now;

      const dx = event.clientX - drag.lastX;
      drag.lastX = event.clientX;

      if (!dx) return;

      const radius = geo.current.r || 400;
      const dTheta = dx / radius;

      drag.v = 0.6 * drag.v + 0.4 * (dTheta * (16.7 / dt));
      drag.moved += Math.abs(dx);
      a.base += dTheta;

      if (!drag.active && drag.moved > 6) {
        drag.active = true;
        a.dragging = true;
        stage.classList.add("cursor-grabbing");

        try {
          stage.setPointerCapture(event.pointerId);
        } catch {
          // Pointer capture can fail if the pointer already ended.
        }
      }
    };

    const endDrag = (event?: PointerEvent) => {
      if (!drag || (event && event.pointerId !== drag.id)) return;

      if (drag.active) {
        a.fling = Math.max(-0.12, Math.min(0.12, drag.v));
        a.flingActive = true;
        a.autoW = 0;
        a.lastDragEnd = performance.now();
        a.suppress = true;
      }

      a.dragging = false;
      stage.classList.remove("cursor-grabbing");
      drag = null;
    };

    const onWindowPointerUp = (event: PointerEvent) => endDrag(event);

    stage.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onWindowPointerUp);
    window.addEventListener("pointercancel", onWindowPointerUp);

    return () => {
      window.cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      visibilityObserver.disconnect();
      stage.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onWindowPointerUp);
      window.removeEventListener("pointercancel", onWindowPointerUp);
    };
  }, [angularSpeed, products.length, stepAngle]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeDetail();
    };

    window.addEventListener("keydown", onKeyDown);

    return () => window.removeEventListener("keydown", onKeyDown);
  }, [closeDetail]);

  return (
    <section
      className="relative isolate min-h-svh select-none overflow-hidden bg-background text-foreground"
      id="lancamentos"
      aria-label="Lançamentos"
    >
      <p className="pointer-events-none absolute inset-x-0 top-[clamp(84px,11vh,116px)] z-30 text-center text-[0.6rem] uppercase tracking-[0.3em] text-foreground-muted">
        Lançamentos
      </p>

      <div
        ref={stageRef}
        className="absolute inset-0 cursor-grab touch-pan-y"
        role="group"
        aria-roledescription="carrossel"
        aria-label="Produtos em destaque"
      >
        {products.map((product, index) => (
          <div
            key={product.id}
            ref={(element) => {
              itemRefs.current[index] = element;
            }}
            className="absolute top-1/2 left-1/2 cursor-pointer opacity-0 will-change-transform"
            role="button"
            tabIndex={0}
            aria-label={`Ver ${product.name}`}
            onClick={() => {
              const a = anim.current;

              if (a.suppress && performance.now() - a.lastDragEnd < 450) return;

              openDetail(index);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                openDetail(index);
              }
            }}
            onPointerEnter={() => {
              if (openRef.current === null && !anim.current.dragging) {
                setHovered(index);
              }
            }}
            onPointerLeave={() => {
              setHovered((current) => (current === index ? null : current));
            }}
            onFocus={() => {
              if (openRef.current === null) setHovered(index);
            }}
          >
            {product.image ? (
              <Image
                className="pointer-events-none object-contain select-none"
                src={product.image}
                alt={product.name}
                fill
                loading="lazy"
                sizes="(max-width: 820px) 86vw, (max-width: 1444px) 36vw, 520px"
                draggable={false}
              />
            ) : null}
          </div>
        ))}

        <div
          className={`pointer-events-none absolute top-[84%] left-1/2 z-40 flex -translate-x-1/2 items-center gap-2.5 transition-opacity duration-300 ${
            open !== null ? "opacity-0" : "opacity-100"
          }`}
          aria-hidden="true"
        >
          {products.map((product, index) => (
            <span
              key={product.id}
              className={`block size-1.5 rounded-full transition-colors duration-300 ${
                index === front ? "bg-foreground" : "bg-foreground/25"
              }`}
            />
          ))}
        </div>

        <button
          ref={closeRef}
          data-no-spring
          data-no-drag
          className="absolute top-1/2 left-1/2 z-330 grid size-11 cursor-pointer place-items-center rounded-full border border-border bg-background/80 text-foreground opacity-0 backdrop-blur-sm transition-opacity duration-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground"
          type="button"
          aria-label="Fechar produto"
          tabIndex={open !== null ? 0 : -1}
          onClick={closeDetail}
        >
          <IconX className="size-4" stroke={1.5} aria-hidden="true" />
        </button>

        <div
          data-no-drag
          inert={open === null}
          className={`absolute z-320 transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] max-[819px]:inset-x-6 max-[819px]:bottom-32 min-[820px]:top-1/2 min-[820px]:right-[6%] min-[820px]:w-[min(30vw,380px)] ${
            open !== null
              ? "translate-y-0 opacity-100 min-[820px]:-translate-y-1/2"
              : "pointer-events-none translate-y-4 opacity-0 min-[820px]:translate-y-[calc(-50%+16px)]"
          }`}
        >
          <h2 className="mt-3 text-[clamp(1.45rem,2.4vw,2.1rem)] leading-[1.15] tracking-[-0.01em]">
            {openProduct.name}
          </h2>
          {openProduct.href.startsWith("https://") ? (
            <a
              data-press-feedback
              className="mt-6 inline-flex min-h-11 items-center gap-2 border-b border-foreground pb-1 text-[0.64rem] uppercase tracking-[0.2em] text-foreground no-underline transition-opacity duration-200 hover:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground"
              href={openProduct.href}
              target="_blank"
              rel="noopener noreferrer"
            >
              Ir ao Produto
              <IconArrowUpRight className="size-4" stroke={1.5} aria-hidden="true" />
            </a>
          ) : (
            <Link
              data-press-feedback
              className="mt-6 inline-flex min-h-11 items-center gap-2 border-b border-foreground pb-1 text-[0.64rem] uppercase tracking-[0.2em] text-foreground no-underline transition-opacity duration-200 hover:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground"
              href={openProduct.href}
            >
              Ir ao Produto
              <IconArrowUpRight className="size-4" stroke={1.5} aria-hidden="true" />
            </Link>
          )}
          <button
            data-no-drag
            className="mt-5 flex min-h-11 w-full cursor-pointer items-center justify-center rounded-full border border-foreground bg-foreground px-5 text-[0.64rem] uppercase tracking-[0.2em] text-background transition-opacity duration-200 hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40"
            type="button"
            disabled={!openProduct.hasStock || !openProduct.variantId || busy}
            onClick={() => void addToCart()}
          >
            {!openProduct.hasStock || !openProduct.variantId
              ? "Indisponível"
              : busy
                ? "Aguarde..."
                : added
                  ? "Adicionado ✓"
                  : "Adicionar ao carrinho"}
          </button>
        </div>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-40 grid grid-cols-[1fr_auto_1fr] items-end gap-6 px-[clamp(24px,8vw,153px)] pb-[clamp(28px,4vw,52px)]">
        <div
          className={`flex items-end gap-5 transition-opacity duration-300 ${
            open !== null ? "opacity-0" : "opacity-100"
          }`}
          aria-live="polite"
        >
          <span className="sr-only">
            {products[displayed].name}
          </span>
          <span
            className="mb-1.5 text-[0.7rem] uppercase tracking-[0.18em]"
            aria-hidden="true"
          >
            {products[displayed].name}
          </span>
        </div>

        <div
          className={`hidden items-center justify-self-center gap-2 pb-1 text-[0.6rem] uppercase tracking-[0.2em] text-foreground-muted transition-opacity duration-300 min-[820px]:flex ${
            open !== null ? "opacity-0" : "opacity-100"
          }`}
        >
          <IconArrowDown className="size-3.5" stroke={1.5} aria-hidden="true" />
          Role para explorar
        </div>

        <span aria-hidden="true" />
      </div>
    </section>
  );
}

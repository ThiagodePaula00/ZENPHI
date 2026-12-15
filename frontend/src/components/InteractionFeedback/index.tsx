"use client";

import { useEffect } from "react";

const PRESSABLE_SELECTOR =
  'button:not(:disabled), [role="button"], input[type="button"], input[type="submit"], a[data-press-feedback]';
const PRESS_EASING = "cubic-bezier(0.2, 1.45, 0.4, 1)";

export default function InteractionFeedback() {
  useEffect(() => {
    const activeAnimations = new WeakMap<HTMLElement, Animation>();
    const iconAnimations = new WeakMap<Element, Animation>();
    const pressedPointers = new Map<number, HTMLElement>();
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    const press = (element: HTMLElement) => {
      if (reducedMotion.matches) return;
      const currentScale = getComputedStyle(element).scale;
      const previous = activeAnimations.get(element);
      if (previous) {
        void previous.finished.catch(() => {});
        previous.cancel();
      }
      const animation = element.animate(
        [{ scale: currentScale === "none" ? "1" : currentScale }, { scale: "0.98" }],
        { duration: 90, easing: "ease-out", fill: "forwards" },
      );
      activeAnimations.set(element, animation);
    };

    const release = (element: HTMLElement) => {
      const previous = activeAnimations.get(element);
      if (!previous) return;

      const currentScale = getComputedStyle(element).scale;
      previous.cancel();
      const animation = element.animate(
        [{ scale: currentScale === "none" ? "0.98" : currentScale }, { scale: "1" }],
        { duration: 420, easing: PRESS_EASING },
      );
      activeAnimations.set(element, animation);
      const cleanup = () => {
        if (activeAnimations.get(element) === animation) {
          activeAnimations.delete(element);
        }
      };
      void animation.finished.then(cleanup, cleanup);
    };

    const findPressable = (target: EventTarget | null) => {
      if (!(target instanceof Element)) return null;
      return target.closest<HTMLElement>(PRESSABLE_SELECTOR);
    };

    const onPointerDown = (event: PointerEvent) => {
      if (!event.isPrimary || event.button !== 0) return;
      const element = findPressable(event.target);
      if (element) {
        pressedPointers.set(event.pointerId, element);
        press(element);
      }
    };
    const onPointerRelease = (event: PointerEvent) => {
      const element = pressedPointers.get(event.pointerId);
      pressedPointers.delete(event.pointerId);
      if (element) release(element);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || (event.key !== "Enter" && event.key !== " ")) return;
      const element = findPressable(event.target);
      if (element) press(element);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      const element = findPressable(event.target);
      if (element) release(element);
    };
    const onArrowClick = (event: MouseEvent) => {
      if (reducedMotion.matches || !(event.target instanceof Element)) return;
      const target = event.target;
      const control = target.closest<Element>(
        'button, a[data-press-feedback]',
      );
      const arrow = control?.querySelector<Element>("[data-navigation-arrow]");
      const heart = target.closest<Element>("[data-interaction-heart]") ??
        control?.querySelector<Element>("[data-interaction-heart]");

      const animateIcon = (
        icon: Element,
        frames: Keyframe[],
        duration: number,
      ) => {
        const previous = iconAnimations.get(icon);
        if (previous) {
          void previous.finished.catch(() => {});
          previous.cancel();
        }
        const animation = icon.animate(frames, {
          duration,
          easing: "cubic-bezier(0.2, 0.85, 0.25, 1)",
        });
        iconAnimations.set(icon, animation);
        const cleanup = () => {
          if (iconAnimations.get(icon) === animation) iconAnimations.delete(icon);
        };
        void animation.finished.then(cleanup, cleanup);
      };

      if (arrow) {
        const forward = arrow.getAttribute("data-navigation-arrow") === "forward";
        const direction = forward ? 1 : -1;
        animateIcon(
          arrow,
          [
            { transform: "rotate(0deg)", offset: 0 },
            { transform: `rotate(${45 * direction}deg)`, offset: 0.35 },
            { transform: `rotate(${45 * direction}deg)`, offset: 0.55 },
            { transform: `rotate(${-5 * direction}deg)`, offset: 0.78 },
            { transform: `rotate(${2 * direction}deg)`, offset: 0.9 },
            { transform: "rotate(0deg)", offset: 1 },
          ],
          460,
        );
      }

      if (heart) {
        animateIcon(
          heart,
          [
            { transform: "scale(1) rotate(0deg)", offset: 0 },
            { transform: "scale(1.1) rotate(-18deg)", offset: 0.15 },
            { transform: "scale(1.1) rotate(18deg)", offset: 0.3 },
            { transform: "scale(1.06) rotate(-15deg)", offset: 0.45 },
            { transform: "scale(1.06) rotate(15deg)", offset: 0.6 },
            { transform: "scale(1.03) rotate(-8deg)", offset: 0.75 },
            { transform: "scale(1.03) rotate(8deg)", offset: 0.88 },
            { transform: "scale(1) rotate(0deg)", offset: 1 },
          ],
          620,
        );
      }
    };

    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("pointerup", onPointerRelease, true);
    document.addEventListener("pointercancel", onPointerRelease, true);
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("keyup", onKeyUp, true);
    document.addEventListener("click", onArrowClick, true);

    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("pointerup", onPointerRelease, true);
      document.removeEventListener("pointercancel", onPointerRelease, true);
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("keyup", onKeyUp, true);
      document.removeEventListener("click", onArrowClick, true);
    };
  }, []);

  return null;
}

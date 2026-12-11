"use client";

import { useEffect, useRef, useState } from "react";

import IntroBrand from "./IntroBrand";
import GoldenSpiral from "./GoldenSpiral";
import styles from "./intro-screen.module.css";

const SPIRAL_DURATION = 2400;
const FADE_DELAY = 450;
const FADE_DURATION = 800;

export default function IntroScreen() {
  const [visible, setVisible] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const startedRef = useRef(false);

  useEffect(() => {
    if (!startedRef.current) {
      try {
        if (window.sessionStorage.getItem("zenphi-intro-seen") === "true") {
          return;
        }

        window.sessionStorage.setItem("zenphi-intro-seen", "true");
      } catch {
        // Keep the intro available when browser storage is disabled.
      }

      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        return;
      }

      startedRef.current = true;
      setVisible(true);
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const leaveTimer = window.setTimeout(
      () => setLeaving(true),
      SPIRAL_DURATION + FADE_DELAY,
    );
    const removeTimer = window.setTimeout(() => {
      setVisible(false);
      document.body.style.overflow = previousOverflow;
    }, SPIRAL_DURATION + FADE_DELAY + FADE_DURATION);

    return () => {
      window.clearTimeout(leaveTimer);
      window.clearTimeout(removeTimer);
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  if (!visible) {
    return null;
  }

  return (
    <div
      className={`${styles.screen} ${leaving ? styles.leaving : ""}`}
      aria-hidden="true"
    >
      <div className={styles.composition}>
        <IntroBrand />
        <GoldenSpiral />
      </div>
    </div>
  );
}

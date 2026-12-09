"use client";

import { useEffect, useState } from "react";

import IntroBrand from "./IntroBrand";
import GoldenSpiral from "./GoldenSpiral";
import styles from "./intro-screen.module.css";

const SPIRAL_DURATION = 2400;
const FADE_DELAY = 450;
const FADE_DURATION = 800;

export default function IntroScreen() {
  const [visible, setVisible] = useState(true);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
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

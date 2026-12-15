"use client";

import { useEffect, useState } from "react";

import IntroBrand from "./IntroBrand";
import GoldenSpiral from "./GoldenSpiral";
import styles from "./intro-screen.module.css";

const SPIRAL_DURATION = 2400;
const FADE_DELAY = 450;
const FADE_DURATION = 800;

export default function IntroScreen() {
  const [visible, setVisible] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    try {
      if (window.sessionStorage.getItem("zenphi-intro-seen") === "true") {
        return;
      }
    } catch {
      // Keep the intro available when browser storage is disabled.
    }

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    let startFrame = 0;
    let leaveTimer = 0;
    let removeTimer = 0;
    let previousOverflow = "";
    let hasLockedScroll = false;

    startFrame = window.requestAnimationFrame(() => {
      try {
        window.sessionStorage.setItem("zenphi-intro-seen", "true");
      } catch {
        // The intro can still play for this visit without browser storage.
      }

      setVisible(true);
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      hasLockedScroll = true;

      leaveTimer = window.setTimeout(
        () => setLeaving(true),
        SPIRAL_DURATION + FADE_DELAY,
      );
      removeTimer = window.setTimeout(() => {
        setVisible(false);
        document.body.style.overflow = previousOverflow;
        hasLockedScroll = false;
      }, SPIRAL_DURATION + FADE_DELAY + FADE_DURATION);
    });

    return () => {
      window.cancelAnimationFrame(startFrame);
      window.clearTimeout(leaveTimer);
      window.clearTimeout(removeTimer);
      if (hasLockedScroll) document.body.style.overflow = previousOverflow;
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

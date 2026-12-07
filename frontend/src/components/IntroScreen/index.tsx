"use client";

import { useEffect, useState } from "react";

import styles from "./intro-screen.module.css";

const logoFonts = [
  "var(--font-michroma)",
  "var(--font-roboto-mono)",
  "var(--font-playfair-display)",
  "var(--font-oswald)",
  "var(--font-space-grotesk)",
  "var(--font-cormorant-garamond)",
  "var(--font-dm-sans)",
];

type IntroPhase = "holding" | "logo-out" | "line-rising" | "leaving";

export default function IntroScreen() {
  const [visible, setVisible] = useState(true);
  const [phase, setPhase] = useState<IntroPhase>("holding");
  const [fontIndex, setFontIndex] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const timer = window.setTimeout(() => setVisible(false), 0);
      return () => window.clearTimeout(timer);
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const fontInterval = window.setInterval(() => {
      setFontIndex(Math.floor(Math.random() * logoFonts.length));
    }, 120);

    const timers: number[] = [];
    timers.push(
      window.setTimeout(() => {
        window.clearInterval(fontInterval);
        setPhase("logo-out");

        timers.push(
          window.setTimeout(() => {
            setPhase("line-rising");

            timers.push(
              window.setTimeout(() => {
                setPhase("leaving");

                timers.push(
                  window.setTimeout(() => {
                    setVisible(false);
                    document.body.style.overflow = previousOverflow;
                  }, 900),
                );
              }, 600),
            );
          }, 100),
        );
      }, 1800),
    );

    return () => {
      window.clearInterval(fontInterval);
      timers.forEach(window.clearTimeout);
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  if (!visible) {
    return null;
  }

  return (
    <div
      className={`${styles.screen} ${phase === "leaving" ? styles.leaving : ""}`}
      aria-hidden="true"
    >
      <span
        className={`${styles.logo} ${phase !== "holding" ? styles.logoOut : ""}`}
        style={{ fontFamily: logoFonts[fontIndex] }}
      >
        ZENϕ
      </span>
      <span
        className={`${styles.line} ${phase === "line-rising" || phase === "leaving" ? styles.lineRising : ""} ${phase === "leaving" ? styles.lineExpanded : ""}`}
      />
    </div>
  );
}

"use client";

import {
  useEffect,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";

const EXIT_DURATION_MS = 240;

type AnimatedDialogProps = {
  open: boolean;
  children: ReactNode;
  overlayClassName: string;
  panelClassName: string;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  closeOnBackdrop?: boolean;
  onClose?: () => void;
};

export default function AnimatedDialog({
  open,
  children,
  overlayClassName,
  panelClassName,
  ariaLabel,
  ariaLabelledBy,
  closeOnBackdrop = true,
  onClose,
}: AnimatedDialogProps) {
  const [present, setPresent] = useState(open);
  const [lastOpenChildren, setLastOpenChildren] = useState(children);

  useEffect(() => {
    if (open) {
      const frame = window.requestAnimationFrame(() => {
        setPresent(true);
        setLastOpenChildren(children);
      });

      return () => window.cancelAnimationFrame(frame);
    }

    if (!present) return;

    const timeout = window.setTimeout(
      () => setPresent(false),
      EXIT_DURATION_MS,
    );

    return () => window.clearTimeout(timeout);
  }, [open, present, children]);

  if (!open && !present) return null;

  function handleBackdropMouseDown(event: MouseEvent<HTMLDivElement>) {
    if (
      closeOnBackdrop &&
      event.target === event.currentTarget &&
      !event.currentTarget.inert
    ) {
      onClose?.();
    }
  }

  return (
    <div
      className={`floating-dialog-backdrop ${!open ? "floating-dialog-closing" : ""} ${overlayClassName}`}
      role="presentation"
      onMouseDown={handleBackdropMouseDown}
      aria-hidden={!open}
      inert={!open}
    >
      <div
        className={`floating-dialog-panel ${panelClassName}`}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-hidden={!open}
        inert={!open}
      >
        {open ? children : lastOpenChildren}
      </div>
    </div>
  );
}

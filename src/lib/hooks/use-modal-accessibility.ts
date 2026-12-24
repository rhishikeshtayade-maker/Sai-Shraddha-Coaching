"use client";

import * as React from "react";

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(",");

interface UseModalAccessibilityOptions {
  open: boolean;
  onClose: () => void;
  disabled?: boolean;
  containerRef: React.RefObject<HTMLElement | null>;
}

/**
 * Adds WCAG modal accessibility:
 * - Saves trigger focus on open and restores it on close.
 * - Moves initial focus into the dialog container.
 * - Traps Tab / Shift+Tab focus within the dialog.
 * - Closes on Escape when `!disabled`.
 */
export function useModalAccessibility({
  open,
  onClose,
  disabled = false,
  containerRef,
}: UseModalAccessibilityOptions) {
  const onCloseRef = React.useRef(onClose);
  const disabledRef = React.useRef(disabled);

  React.useEffect(() => {
    onCloseRef.current = onClose;
    disabledRef.current = disabled;
  });

  React.useEffect(() => {
    if (!open) return;

    const previouslyFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const container = containerRef.current;
    if (container) {
      const focusables = Array.from(
        container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).filter((el) => el.offsetParent !== null || el === document.activeElement);
      const target = focusables[0] ?? container;
      target.focus();
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (!disabledRef.current) {
          e.preventDefault();
          onCloseRef.current();
        }
        return;
      }

      if (e.key !== "Tab" || !containerRef.current) return;

      const focusables = Array.from(
        containerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).filter((el) => !el.hasAttribute("disabled"));

      if (focusables.length === 0) {
        e.preventDefault();
        containerRef.current.focus();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;

      if (e.shiftKey) {
        if (!active || active === first || !containerRef.current.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else {
        if (!active || active === last || !containerRef.current.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (previouslyFocused && previouslyFocused.isConnected) {
        previouslyFocused.focus();
      }
    };
  }, [open, containerRef]);
}

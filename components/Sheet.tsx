"use client";

import { useEffect, useRef, type ReactNode, type RefObject } from "react";

interface SheetProps {
  /** id of the element that names the dialog. */
  labelledBy: string;
  onClose: () => void;
  children: ReactNode;
  /** Element to focus on open; defaults to the close button. */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** Tailwind max-width class for the desktop modal. */
  widthClass?: string;
}

/**
 * Shared overlay: bottom sheet on phones, centered modal from `sm` up.
 * Closes on Escape, backdrop tap, and the close button; locks page scroll
 * and returns focus to where it was when it closes.
 */
export function Sheet({
  labelledBy,
  onClose,
  children,
  initialFocusRef,
  widthClass = "sm:max-w-3xl",
}: SheetProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    (initialFocusRef?.current ?? closeRef.current)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      previouslyFocused?.focus();
    };
  }, [onClose, initialFocusRef]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <div
        className="absolute inset-0 bg-black/65 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
        data-testid="sheet-backdrop"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        className={`relative max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-surface shadow-2xl shadow-black/50 sm:rounded-3xl ${widthClass}`}
      >
        <div className="sticky top-0 z-10 flex justify-center bg-surface/95 pb-1 pt-2 sm:hidden">
          <span className="h-1.5 w-12 rounded-full bg-mauve/40" aria-hidden="true" />
        </div>
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          className="absolute right-3 top-3 z-20 flex h-9 w-9 items-center justify-center rounded-full bg-plum/80 text-ink transition hover:bg-plum focus-visible:outline-2 focus-visible:outline-lavender"
          aria-label="Close"
        >
          <span aria-hidden="true" className="text-lg leading-none">
            ×
          </span>
        </button>
        {children}
      </div>
    </div>
  );
}

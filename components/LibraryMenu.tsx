"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ghostButtonClass } from "./form-bits";

/**
 * The single "Library" button (signed in): Import JSON…, Export JSON, Export CSV.
 * Closes on outside click, Escape and after choosing; arrow keys move between items.
 */
export function LibraryMenu({
  onImport,
  onExportJson,
  onExportCsv,
  canExport,
}: {
  onImport: () => void;
  onExportJson: () => void;
  onExportCsv: () => void;
  canExport: boolean;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const menuRef = useRef<HTMLDivElement>(null);
  // The menu opens under the button, right-aligned; if that would run off the left edge of the screen,
  // left-align it (set on the element directly: it is re-created on every open).
  useLayoutEffect(() => {
    const el = menuRef.current;
    if (open && el && el.getBoundingClientRect().left < 8) {
      el.style.left = "0";
      el.style.right = "auto";
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);

  useEffect(() => {
    if (open) rootRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus();
  }, [open]);

  const items = [
    { label: "Import JSON…", run: onImport, disabled: false },
    { label: "Export JSON", run: onExportJson, disabled: !canExport },
    { label: "Export CSV", run: onExportCsv, disabled: !canExport },
  ];

  const move = (dir: 1 | -1) => {
    const nodes = Array.from(rootRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? []);
    if (nodes.length === 0) return;
    const i = nodes.indexOf(document.activeElement as HTMLButtonElement);
    nodes[(i + dir + nodes.length) % nodes.length].focus();
  };

  return (
    <div
      ref={rootRef}
      className="relative"
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.stopPropagation();
          setOpen(false);
          buttonRef.current?.focus();
        } else if (open && e.key === "ArrowDown") {
          e.preventDefault();
          move(1);
        } else if (open && e.key === "ArrowUp") {
          e.preventDefault();
          move(-1);
        }
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((v) => !v)}
        className={`${ghostButtonClass} gap-1.5`}
      >
        Library
        <span aria-hidden="true" className="text-[10px]">
          ▾
        </span>
      </button>
      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label="Library"
          className={`absolute right-0 z-30 mt-2 flex min-w-44 flex-col rounded-2xl bg-surface-2 p-1.5 shadow-xl shadow-black/40 ring-1 ring-white/10`}
        >
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              disabled={it.disabled}
              onClick={() => {
                setOpen(false);
                it.run();
              }}
              className="min-h-10 rounded-xl px-3.5 text-left text-sm text-ink transition hover:bg-lavender/15 focus-visible:bg-lavender/15 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
            >
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

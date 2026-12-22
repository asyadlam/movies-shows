"use client";

import type { WatchStatus } from "@/lib/types";

const base =
  "inline-flex min-h-10 min-w-0 flex-1 items-center justify-center rounded-full px-3 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-lavender disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-9";

/**
 * One-tap status shortcuts for signed-in titles: "Start watching" (Want to Watch only)
 * and "Mark watched" (Want to Watch or Watching). Renders nothing for watched titles.
 */
export function QuickStatusButtons({
  status,
  busy,
  onChange,
  className = "",
}: {
  status: WatchStatus;
  busy: boolean;
  onChange: (next: WatchStatus) => void;
  className?: string;
}) {
  if (status === "watched") return null;
  return (
    <div className={`flex gap-2 ${className}`}>
      {status === "want-to-watch" && (
        <button
          type="button"
          disabled={busy}
          onClick={() => onChange("watching")}
          className={`${base} bg-lavender text-plum hover:brightness-105`}
        >
          Start watching
        </button>
      )}
      <button
        type="button"
        disabled={busy}
        onClick={() => onChange("watched")}
        className={`${base} text-lavender ring-1 ring-inset ring-lavender/40 hover:bg-lavender/10`}
      >
        Mark watched
      </button>
    </div>
  );
}

"use client";

import type { GenreCount } from "@/lib/library";

/**
 * One "All genres" dropdown with counts ("Drama (14)"), replacing the chip row.
 * A native <select> (best on phones); when a genre is chosen a × button next to it resets to All.
 */
export function GenreFilter({
  counts,
  value,
  onChange,
}: {
  counts: GenreCount[];
  /** The active genre, or null for All genres. */
  value: string | null;
  onChange: (genre: string | null) => void;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <label className="flex items-center gap-2 text-sm text-mauve">
        <span className="sr-only">Genre</span>
        <select
          aria-label="Filter by genre"
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value || null)}
          className={`max-w-[11rem] rounded-full px-4 py-2.5 text-sm outline-none ring-1 focus:ring-lavender/60 sm:max-w-none ${
            value ? "bg-lavender/20 text-lavender ring-lavender/40" : "bg-surface text-ink ring-transparent"
          }`}
        >
          <option value="">All genres</option>
          {counts.map((c) => (
            <option key={c.genre} value={c.genre}>
              {c.genre} ({c.count})
            </option>
          ))}
        </select>
      </label>
      {value && (
        <button
          type="button"
          onClick={() => onChange(null)}
          aria-label={`Clear genre filter (${value})`}
          className="flex h-10 w-10 items-center justify-center rounded-full bg-surface text-mauve transition hover:text-ink focus-visible:outline-2 focus-visible:outline-lavender"
        >
          <span aria-hidden="true">×</span>
        </button>
      )}
    </div>
  );
}

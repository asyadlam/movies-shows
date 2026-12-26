"use client";

import type { LanguageCount, LanguageKey } from "@/lib/language";

/**
 * "All languages" dropdown with counts, next to the genre dropdown. Only languages present in the
 * current tab are listed; K-drama (Korean TV, derived from origin country + kind) is listed under
 * its own label because it is not a language. A × resets to All.
 */
export function LanguageFilter({
  counts,
  value,
  onChange,
}: {
  counts: LanguageCount[];
  value: LanguageKey | null;
  onChange: (key: LanguageKey | null) => void;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <label className="flex items-center gap-2 text-sm text-mauve">
        <span className="sr-only">Language</span>
        <select
          aria-label="Filter by language"
          value={value ?? ""}
          onChange={(e) => onChange((e.target.value || null) as LanguageKey | null)}
          className={`max-w-[11rem] rounded-full px-4 py-2.5 text-sm outline-none ring-1 focus:ring-lavender/60 sm:max-w-none ${
            value ? "bg-lavender/20 text-lavender ring-lavender/40" : "bg-surface text-ink ring-transparent"
          }`}
        >
          <option value="">All languages</option>
          {counts.map((c) => (
            <option key={c.key} value={c.key}>
              {c.label} ({c.count})
            </option>
          ))}
        </select>
      </label>
      {value && (
        <button
          type="button"
          onClick={() => onChange(null)}
          aria-label="Clear language filter"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-surface text-mauve transition hover:text-ink focus-visible:outline-2 focus-visible:outline-lavender"
        >
          <span aria-hidden="true">×</span>
        </button>
      )}
    </div>
  );
}

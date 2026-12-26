"use client";

import type { SearchResult } from "@/lib/search";
import { originalLine } from "@/lib/language";
import { SOURCE_LABELS } from "@/lib/search";
import { KindPill } from "./badges";
import { Poster } from "./Poster";

/** One TMDB / TVMaze match to choose from: poster, title, year, Movie / TV label, source. */
export function CandidateRow({
  result,
  selected = false,
  badge,
  actionLabel,
  disabled = false,
  onSelect,
}: {
  result: SearchResult;
  selected?: boolean;
  /** e.g. "Exact match" */
  badge?: string;
  /** When set, shows a trailing button-looking label instead of a selected check. */
  actionLabel?: string;
  disabled?: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={disabled}
      aria-pressed={actionLabel ? undefined : selected}
      aria-label={`${actionLabel ?? "Choose"} ${result.title} (${result.kind === "movie" ? "movie" : "TV series"}${result.year ? `, ${result.year}` : ""})`}
      className={`flex w-full items-center gap-3 rounded-2xl p-2 text-left transition focus-visible:outline-2 focus-visible:outline-lavender disabled:cursor-not-allowed disabled:opacity-60 ${
        selected ? "bg-lavender/15 ring-2 ring-inset ring-lavender" : "bg-plum/60 enabled:hover:bg-surface-2"
      }`}
    >
      <div className="w-10 shrink-0">
        <Poster src={result.posterUrl} title={result.title} sizes="40px" className="rounded-lg" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <KindPill kind={result.kind} />
          <span className="text-sm font-semibold text-ink">{result.year ?? "Year unknown"}</span>
          {badge && (
            <span className="rounded-full bg-lavender/20 px-2 py-0.5 text-[11px] font-semibold text-lavender">
              {badge}
            </span>
          )}
        </div>
        <span className="truncate text-sm font-semibold text-ink">{result.title}</span>
        {originalLine(result) && <span className="truncate text-[11px] text-mauve/80">{originalLine(result)}</span>}
        <span className="text-[11px] text-mauve/70">via {SOURCE_LABELS[result.externalSource]}</span>
      </div>
      {actionLabel ? (
        <span className="shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold text-lavender ring-1 ring-inset ring-lavender/40">
          {actionLabel}
        </span>
      ) : (
        selected && (
          <span aria-hidden="true" className="shrink-0 pr-1 text-lavender">
            ✓
          </span>
        )
      )}
    </button>
  );
}

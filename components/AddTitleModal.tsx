"use client";

import { useMemo, useRef, useState } from "react";
import type { Title } from "@/lib/types";
import { originalLine } from "@/lib/language";
import {
  countByKind,
  filterResultsByKind,
  KIND_FILTER_LABELS,
  resultKey,
  SOURCE_LABELS,
  sourceNotes,
  titlesInBothKinds,
  type KindFilter,
  type SearchResult,
  type SeasonDraft,
} from "@/lib/search";
import {
  blankManualDraft,
  draftFromResult,
  isInLibrary,
  libraryKeys,
  type TitleDraft,
} from "@/lib/add-title";
import { Sheet } from "./Sheet";
import { Poster } from "./Poster";
import { GenreChip } from "./badges";
import { AddTitleForm } from "./AddTitleForm";
import { useTitleSearch, type SearchView } from "./useTitleSearch";
import type { ActionResult } from "./useLibrary";

interface AddTitleModalProps {
  titles: Title[];
  /**
   * Signed-out / not-configured mode: search still works, but choosing a result (or
   * "Add manually") calls `onBlocked` instead of opening the add form.
   */
  gate?: { message: string; onBlocked: () => void };
  /** Saves to the user's account; resolves with the outcome (the modal is closed by the parent on success). */
  onAdd: (draft: TitleDraft, seasons: SeasonDraft[]) => Promise<ActionResult>;
  onClose: () => void;
}

type Step = { kind: "search" } | { kind: "form"; draft: TitleDraft; mode: "result" | "manual" };

/** "Add a title": search both APIs, pick a result (or add manually), fill the form. */
export function AddTitleModal({ titles, gate, onAdd, onClose }: AddTitleModalProps) {
  const [step, setStep] = useState<Step>({ kind: "search" });
  const [query, setQuery] = useState("");
  const [kindFilter, setKindFilter] = useState<KindFilter>("all");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState(false); // the database said it's already there
  const inputRef = useRef<HTMLInputElement>(null);
  const { view, retry } = useTitleSearch(query);
  const keys = useMemo(() => libraryKeys(titles), [titles]);

  const resetSave = () => {
    setSaveError(null);
    setDuplicate(false);
  };
  const openManual = () => {
    if (gate) return gate.onBlocked();
    resetSave();
    setStep({ kind: "form", draft: blankManualDraft(), mode: "manual" });
  };
  const openResult = (r: SearchResult) => {
    if (gate) return gate.onBlocked();
    resetSave();
    setStep({ kind: "form", draft: draftFromResult(r), mode: "result" });
  };
  const save = async (draft: TitleDraft, seasons: SeasonDraft[]) => {
    setSaving(true);
    resetSave();
    const result = await onAdd(draft, seasons);
    setSaving(false);
    if (!result.ok) {
      if (result.duplicate) setDuplicate(true);
      else setSaveError(result.error);
    }
  };

  return (
    <Sheet
      labelledBy="add-title-heading"
      onClose={onClose}
      initialFocusRef={step.kind === "search" ? inputRef : undefined}
      widthClass="sm:max-w-2xl"
    >
      {step.kind === "search" ? (
        <div className="flex flex-col gap-4 p-5 pt-3 sm:p-7">
          <div className="pr-10">
            <h2 id="add-title-heading" className="text-2xl font-semibold text-ink">
              Add a title
            </h2>
            <p className="mt-1 text-sm text-mauve">
              Search movies (TMDB) and TV shows (TVMaze) by title.
            </p>
            {gate && (
              <p
                role="note"
                className="mt-3 rounded-2xl bg-lavender/10 px-4 py-2.5 text-sm text-lavender ring-1 ring-inset ring-lavender/25"
              >
                {gate.message}
              </p>
            )}
          </div>

          <label className="relative block">
            <span className="sr-only">Search for a movie or TV show</span>
            <SearchIcon />
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. Severance, Inception, The Bear"
              autoComplete="off"
              className="w-full rounded-full bg-plum py-3 pl-10 pr-4 text-base text-ink placeholder:text-mauve/70 outline-none ring-1 ring-mauve/20 transition focus:ring-lavender/70"
            />
          </label>

          <SearchBody
            view={view}
            keys={keys}
            kindFilter={kindFilter}
            onKindFilter={setKindFilter}
            onPick={openResult}
            onRetry={retry}
            onManual={openManual}
          />

          <div className="flex flex-col gap-3 border-t border-white/5 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-mauve">{gate ? "Search is open to everyone." : "Titles you add are saved to your account."}</p>
            <button
              type="button"
              onClick={openManual}
              className="shrink-0 rounded-full px-4 py-2 text-sm font-medium text-lavender ring-1 ring-inset ring-lavender/40 transition hover:bg-lavender/10"
            >
              Add manually
            </button>
          </div>
        </div>
      ) : (
        <AddTitleForm
          key={`${step.draft.externalSource}:${step.draft.externalId ?? "manual"}`}
          initialDraft={step.draft}
          mode={step.mode}
          alreadyInLibrary={duplicate || isInLibrary(keys, step.draft)}
          saving={saving}
          saveError={saveError}
          onBack={() => {
            resetSave();
            setStep({ kind: "search" });
          }}
          onSave={(draft, seasons) => void save(draft, seasons)}
        />
      )}
    </Sheet>
  );
}

function SearchBody({
  view,
  keys,
  kindFilter,
  onKindFilter,
  onPick,
  onRetry,
  onManual,
}: {
  view: SearchView;
  keys: Set<string>;
  kindFilter: KindFilter;
  onKindFilter: (f: KindFilter) => void;
  onPick: (r: SearchResult) => void;
  onRetry: () => void;
  onManual: () => void;
}) {
  if (view.status === "idle") {
    return (
      <p className="rounded-2xl bg-plum/60 px-4 py-6 text-center text-sm text-mauve">
        Type at least 2 characters to search.
      </p>
    );
  }
  if (view.status === "loading") {
    return (
      <div role="status" className="flex items-center justify-center gap-3 rounded-2xl bg-plum/60 px-4 py-6 text-sm text-mauve">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-lavender/30 border-t-lavender" aria-hidden="true" />
        Searching TMDB and TVMaze…
      </div>
    );
  }
  if (view.status === "error") {
    return (
      <div role="alert" className="rounded-2xl bg-plum/60 px-4 py-6 text-center text-sm">
        <p className="text-ink">{view.error}</p>
        {sourceNotes(view.sources).length > 0 && (
          <ul className="mt-2 text-xs text-mauve">
            {sourceNotes(view.sources).map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        )}
        <div className="mt-3 flex justify-center gap-4">
          <button type="button" onClick={onRetry} className="font-medium text-lavender hover:underline">
            Try again
          </button>
          <button type="button" onClick={onManual} className="font-medium text-lavender hover:underline">
            Add it manually
          </button>
        </div>
      </div>
    );
  }

  const counts = countByKind(view.results);
  const shown = filterResultsByKind(view.results, kindFilter);
  const bothKinds = titlesInBothKinds(view.results);
  const notes = view.sources ? sourceNotes(view.sources) : legacyNotes(view.failedSources);

  return (
    <div className="flex flex-col gap-3">
      <KindFilterChips value={kindFilter} counts={counts} onChange={onKindFilter} />
      {notes.length > 0 && (
        <ul role="status" aria-label="Search source notes" className="flex flex-col gap-1 rounded-2xl bg-lavender/10 px-4 py-2.5 text-xs text-ink/90 ring-1 ring-inset ring-lavender/25">
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      {view.results.length === 0 ? (
        <div className="rounded-2xl bg-plum/60 px-4 py-6 text-center text-sm">
          <p className="text-ink">No matches — try another spelling, or add it manually</p>
          <button type="button" onClick={onManual} className="mt-3 font-medium text-lavender hover:underline">
            Add manually
          </button>
        </div>
      ) : shown.length === 0 ? (
        <div className="rounded-2xl bg-plum/60 px-4 py-6 text-center text-sm">
          <p className="text-ink">
            No {kindFilter === "movie" ? "movie" : "TV"} results for this search.
          </p>
          <button
            type="button"
            onClick={() => onKindFilter("all")}
            className="mt-3 font-medium text-lavender hover:underline"
          >
            Show all {counts.all} results
          </button>
        </div>
      ) : (
        <ul className="flex flex-col gap-2" aria-label="Search results">
          {shown.map((r) => (
            <li key={resultKey(r)}>
              <ResultRow
                result={r}
                inLibrary={isInLibrary(keys, r)}
                alsoOtherKind={bothKinds.has(resultKey(r))}
                onPick={onPick}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Fallback if an older server responds without per-source outcomes. */
function legacyNotes(failed: string[]): string[] {
  return failed.length > 0 ? ["Some results are unavailable right now."] : [];
}

function KindFilterChips({
  value,
  counts,
  onChange,
}: {
  value: KindFilter;
  counts: Record<KindFilter, number>;
  onChange: (f: KindFilter) => void;
}) {
  return (
    <div role="group" aria-label="Filter results by kind" className="flex flex-wrap gap-2">
      {(["all", "movie", "tv"] as KindFilter[]).map((f) => {
        const on = f === value;
        return (
          <button
            key={f}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(f)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-lavender ${
              on ? "bg-lavender text-plum" : "bg-mauve/15 text-mauve hover:bg-mauve/25 hover:text-ink"
            }`}
          >
            {KIND_FILTER_LABELS[f]}
            <span className={`ml-1.5 ${on ? "text-plum/70" : "text-mauve/70"}`}>{counts[f]}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Prominent kind pill: movies and TV look clearly different. */
function KindPill({ kind }: { kind: SearchResult["kind"] }) {
  return kind === "movie" ? (
    <span className="rounded-md bg-lavender px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-plum">
      Movie
    </span>
  ) : (
    <span className="rounded-md px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-lavender ring-1 ring-inset ring-lavender/70">
      TV series
    </span>
  );
}

function ResultRow({
  result,
  inLibrary,
  alsoOtherKind,
  onPick,
}: {
  result: SearchResult;
  inLibrary: boolean;
  alsoOtherKind: boolean;
  onPick: (r: SearchResult) => void;
}) {
  const kindWord = result.kind === "movie" ? "movie" : "TV series";
  return (
    <button
      type="button"
      disabled={inLibrary}
      onClick={() => onPick(result)}
      aria-label={
        inLibrary
          ? `${result.title} (${kindWord}${result.year ? `, ${result.year}` : ""}) is already in your library`
          : `Add ${result.title} (${kindWord}${result.year ? `, ${result.year}` : ""})`
      }
      className="flex w-full items-center gap-3 rounded-2xl bg-plum/60 p-2.5 text-left transition enabled:hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-70 focus-visible:outline-2 focus-visible:outline-lavender"
    >
      <div className="w-14 shrink-0">
        <Poster src={result.posterUrl} title={result.title} sizes="56px" className="rounded-xl" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <KindPill kind={result.kind} />
          <span className="text-sm font-semibold text-ink">{result.year ?? "Year unknown"}</span>
          <span className="text-[11px] text-mauve/70">via {SOURCE_LABELS[result.externalSource]}</span>
        </div>
        <span className="truncate font-semibold text-ink">{result.title}</span>
        {originalLine(result) && (
          <span className="truncate text-xs text-mauve/80" data-testid="original-line">
            {originalLine(result)}
          </span>
        )}
        {alsoOtherKind && (
          <span className="text-[11px] text-lavender/90">
            Same title is also a {result.kind === "movie" ? "TV series" : "movie"} — check the label
          </span>
        )}
        <div className="flex flex-wrap gap-1">
          {result.genres.slice(0, 3).map((g) => (
            <GenreChip key={g} genre={g} />
          ))}
        </div>
      </div>
      {inLibrary && (
        <span className="shrink-0 rounded-full bg-lavender/20 px-2.5 py-1 text-[11px] font-semibold text-lavender ring-1 ring-inset ring-lavender/40">
          In your library
        </span>
      )}
    </button>
  );
}

function SearchIcon() {
  return (
    <svg
      viewBox="0 0 20 20"
      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-mauve"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <circle cx="9" cy="9" r="6" />
      <path d="m14 14 4 4" strokeLinecap="round" />
    </svg>
  );
}

"use client";

import { useState } from "react";
import type { Title } from "@/lib/types";
import { candidatesForTitle, searchQueryFor, sourceProblem } from "@/lib/enrich";
import { fetchSearch } from "@/lib/enrich-client";
import type { SearchResult } from "@/lib/search";
import { CandidateRow } from "./CandidateRow";
import { ghostButtonClass, Notice } from "./form-bits";
import type { LibraryActions } from "./useLibrary";

type View =
  | { kind: "idle" }
  | { kind: "searching" }
  | { kind: "results"; candidates: SearchResult[]; autoIndex: number | null }
  | { kind: "message"; tone: "info" | "error"; text: string };

/**
 * "Find poster and details" for a title that was added by hand (or imported without a match).
 * Same matching rule as the import: an exact title + kind (+ year) match is marked as such,
 * anything else is a list to pick from. Choosing one updates this title in place; status, verdict,
 * rating, notes and season progress are kept.
 */
export function EnrichPanel({
  title,
  actions,
  onDone,
  languageOnly = false,
}: {
  title: Title;
  actions: LibraryActions;
  onDone: (message: string) => void;
  /** A title that already has details: only its own entry is offered, to fill in the language info. */
  languageOnly?: boolean;
}) {
  const [view, setView] = useState<View>({ kind: "idle" });
  const [applying, setApplying] = useState(false);

  const search = async () => {
    const query = searchQueryFor(title.title);
    if (!query) {
      setView({ kind: "message", tone: "error", text: "This title is too short or too long to search for." });
      return;
    }
    setView({ kind: "searching" });
    const outcome = await fetchSearch(query).catch(() => ({ ok: false as const, error: "Couldn't reach search." }));
    if (!outcome.ok) {
      setView({ kind: "message", tone: "error", text: outcome.error });
      return;
    }
    const found = candidatesForTitle(title, outcome.body.results);
    const own = languageOnly ? found.candidates.filter((c) => c.externalSource === title.externalSource && c.externalId === title.externalId) : null;
    const candidates = own ?? found.candidates;
    const autoIndex = own ? (own.length > 0 ? 0 : null) : found.autoIndex;
    if (candidates.length === 0) {
      setView({
        kind: "message",
        tone: "info",
        text:
          sourceProblem(title.kind, outcome.body.sources) ??
          `No ${title.kind === "movie" ? "movie" : "TV series"} match found for “${title.title}”.`,
      });
      return;
    }
    setView({ kind: "results", candidates, autoIndex });
  };

  const apply = async (result: SearchResult) => {
    if (applying) return;
    setApplying(true);
    const res = await actions.enrichTitle(title.id, result);
    setApplying(false);
    if (res.ok) {
      onDone(`Updated “${title.title}” with details from ${result.externalSource === "tmdb" ? "TMDB" : "TVMaze"}.${res.note ? ` ${res.note}` : ""}`);
    } else {
      setView({ kind: "message", tone: "error", text: res.error });
    }
  };

  return (
    <div className="flex flex-col gap-2 rounded-2xl bg-plum/60 p-3.5" data-testid="enrich-panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-ink">{languageOnly ? "No language info yet" : "No poster or details yet"}</p>
          <p className="text-xs text-mauve">
            {languageOnly
              ? "Look this title up again to add its original title and language. Nothing else changes."
              : "Match this title on TMDB / TVMaze. Your status, notes and progress stay as they are."}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void search()}
          disabled={view.kind === "searching" || applying}
          className={ghostButtonClass}
        >
          {view.kind === "searching" ? "Searching…" : languageOnly ? "Add language info" : "Find poster and details"}
        </button>
      </div>

      {view.kind === "message" && <Notice tone={view.tone}>{view.text}</Notice>}

      {view.kind === "results" && (
        <div className="flex flex-col gap-2" aria-label="Possible matches">
          <p className="text-xs text-mauve">
            {view.autoIndex !== null ? "This looks like an exact match:" : "No exact match. Pick the right one, if any:"}
          </p>
          {view.candidates.map((c, i) => (
            <CandidateRow
              key={`${c.externalSource}:${c.externalId}`}
              result={c}
              badge={i === view.autoIndex ? "Exact match" : undefined}
              actionLabel="Use this"
              disabled={applying}
              onSelect={() => void apply(c)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

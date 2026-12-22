"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import type { Title } from "@/lib/types";
import { libraryKeys } from "@/lib/add-title";
import {
  buildFinalPlan,
  enrichedSummaryText,
  needsMatching,
  resolveEntries,
  seasonsForMatch,
  type FinalPlan,
  type Resolution,
  type ReviewPicks,
} from "@/lib/enrich";
import { browserEnrichDeps, fetchSeasonDrafts } from "@/lib/enrich-client";
import {
  MAX_IMPORT_BYTES,
  parseImportText,
  planImport,
  summaryText,
  type ImportEntry,
  type ImportPlan,
  type ImportSeason,
  type ImportSummary,
} from "@/lib/import";
import { CandidateRow } from "./CandidateRow";
import { Sheet } from "./Sheet";
import { ghostButtonClass, Notice, primaryButtonClass } from "./form-bits";

interface ImportModalProps {
  titles: Title[];
  onImport: (
    entries: ImportEntry[],
    onProgress: (done: number, total: number) => void,
  ) => Promise<{ imported: number; duplicates: number; failed: number }>;
  onClose: () => void;
}

type Done =
  | { matching: false; summary: ImportSummary }
  | { matching: true; text: string; failed: boolean; notes: { title: string; note: string }[] };

type Step =
  | { kind: "choose" }
  | { kind: "preview"; fileName: string; plan: ImportPlan }
  | { kind: "matching"; done: number; total: number }
  | { kind: "review"; plan: ImportPlan; resolutions: Resolution[]; picks: ReviewPicks }
  | { kind: "importing"; done: number; total: number; label: string }
  | { kind: "done"; result: Done };

/**
 * "Import JSON": pick a file, optionally match posters and details automatically, review the
 * uncertain matches, import, and get a summary. Nothing is written until the final import step;
 * cancelling while matching or reviewing leaves the library untouched.
 */
export function ImportModal({ titles, onImport, onClose }: ImportModalProps) {
  const [step, setStep] = useState<Step>({ kind: "choose" });
  const [error, setError] = useState<string | null>(null);
  const [matchOn, setMatchOn] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Closing the dialog while matching stops the searches.
  useEffect(() => () => abortRef.current?.abort(), []);

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow picking the same file again
    if (!file) return;
    setError(null);
    if (file.size > MAX_IMPORT_BYTES) {
      setError("That file is too large (limit 2 MB).");
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      setError("Couldn't read that file.");
      return;
    }
    const parsed = parseImportText(text);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    setStep({ kind: "preview", fileName: file.name, plan: planImport(parsed.items, titles) });
  };

  /** Write the final list and show the summary. */
  const write = async (plan: ImportPlan, final: FinalPlan | null) => {
    const entries = final ? final.entries.map((p) => p.entry) : plan.entries;
    setStep({ kind: "importing", done: 0, total: entries.length, label: "Importing" });
    const outcome = await onImport(entries, (done, total) =>
      setStep({ kind: "importing", done, total, label: "Importing" }),
    );
    const invalid = plan.invalid.length;
    if (!final) {
      const duplicates = plan.duplicates + outcome.duplicates;
      setStep({
        kind: "done",
        result: {
          matching: false,
          summary: { imported: outcome.imported, invalid, duplicates, skipped: invalid + duplicates, failed: outcome.failed },
        },
      });
      return;
    }
    setStep({
      kind: "done",
      result: {
        matching: true,
        failed: outcome.failed > 0,
        notes: final.entries.filter((p) => p.note).map((p) => ({ title: p.entry.title, note: p.note as string })),
        text: enrichedSummaryText({
          imported: outcome.imported,
          matched: final.matched,
          matchedWithoutPoster: final.matchedWithoutPoster,
          keptManual: final.keptManual,
          duplicates: plan.duplicates + final.duplicates.length + outcome.duplicates,
          invalid,
          failed: outcome.failed,
        }),
      },
    });
  };

  /** Combine resolutions and review picks into the final list (fetching seasons for chosen TV shows), then write. */
  const finish = async (plan: ImportPlan, resolutions: Resolution[], picks: ReviewPicks) => {
    setStep({ kind: "importing", done: 0, total: plan.entries.length, label: "Preparing" });
    const pickSeasons: Record<number, ImportSeason[]> = {};
    for (const [key, pick] of Object.entries(picks)) {
      const i = Number(key);
      if (!pick || pick.kind !== "tv" || plan.entries[i].seasons.length > 0) continue;
      const drafts = await fetchSeasonDrafts(pick.externalId);
      if (drafts) pickSeasons[i] = seasonsForMatch(plan.entries[i].status, drafts);
    }
    const final = buildFinalPlan(plan.entries, resolutions, picks, pickSeasons, libraryKeys(titles));
    await write(plan, final);
  };

  const start = async (plan: ImportPlan, fileName: string) => {
    const eligible = plan.entries.filter(needsMatching).length;
    if (!matchOn || eligible === 0) return write(plan, null);

    const controller = new AbortController();
    abortRef.current = controller;
    setStep({ kind: "matching", done: 0, total: plan.entries.length });
    const outcome = await resolveEntries(plan.entries, browserEnrichDeps, {
      signal: controller.signal,
      onProgress: (done, total) => setStep({ kind: "matching", done, total }),
    });
    abortRef.current = null;
    if (outcome.cancelled) {
      setError("Matching cancelled. Nothing was imported.");
      setStep({ kind: "preview", fileName, plan });
      return;
    }
    if (outcome.resolutions.some((r) => r.status === "review")) {
      setStep({ kind: "review", plan, resolutions: outcome.resolutions, picks: {} });
      return;
    }
    await finish(plan, outcome.resolutions, {});
  };

  return (
    <Sheet labelledBy="import-heading" onClose={onClose} widthClass="sm:max-w-xl">
      <div className="flex flex-col gap-4 p-5 pt-3 sm:p-7">
        <div className="pr-10">
          <h2 id="import-heading" className="text-2xl font-semibold text-ink">
            Import JSON
          </h2>
          <p className="mt-1 text-sm text-mauve">
            Add titles from a JSON file (a list of title objects — see the README for the format). Duplicates
            are skipped.
          </p>
        </div>

        {step.kind === "choose" && (
          <>
            <input
              ref={inputRef}
              type="file"
              accept="application/json,.json"
              onChange={onFile}
              className="sr-only"
              aria-label="Choose a JSON file"
              data-testid="import-file"
            />
            <button type="button" onClick={() => inputRef.current?.click()} className={`${primaryButtonClass} self-start`}>
              Choose a .json file
            </button>
          </>
        )}

        {error && <Notice tone={error.startsWith("Matching cancelled") ? "info" : "error"}>{error}</Notice>}

        {step.kind === "preview" && (
          <Preview
            step={step}
            matchOn={matchOn}
            onMatchOn={setMatchOn}
            onStart={() => void start(step.plan, step.fileName)}
            onChooseAnother={() => {
              setError(null);
              setStep({ kind: "choose" });
            }}
          />
        )}

        {step.kind === "matching" && (
          <div className="flex flex-col gap-3">
            <p role="status" className="text-sm text-ink">
              Matching {Math.min(step.done + 1, step.total)} of {step.total}…
            </p>
            <div className="h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
              <div
                className="h-full rounded-full bg-lavender transition-all"
                style={{ width: `${step.total ? Math.round((step.done / step.total) * 100) : 0}%` }}
              />
            </div>
            <p className="text-xs text-mauve">
              Looking each title up on TMDB and TVMaze through this site. Nothing is saved yet.
            </p>
            <button type="button" onClick={() => abortRef.current?.abort()} className={`${ghostButtonClass} self-start`}>
              Cancel
            </button>
          </div>
        )}

        {step.kind === "review" && (
          <Review
            step={step}
            onPick={(i, pick) => setStep({ ...step, picks: { ...step.picks, [i]: pick } })}
            onImport={() => void finish(step.plan, step.resolutions, step.picks)}
            onCancel={() => {
              setError("Import cancelled. Nothing was imported.");
              setStep({ kind: "choose" });
            }}
          />
        )}

        {step.kind === "importing" && (
          <p role="status" className="text-sm text-ink">
            {step.label}… {step.done} of {step.total}
          </p>
        )}

        {step.kind === "done" && (
          <>
            <Notice tone={doneIsProblem(step.result) ? "error" : "info"}>
              {step.result.matching ? step.result.text : summaryText(step.result.summary)}
            </Notice>
            {step.result.matching && step.result.notes.length > 0 && (
              <details className="rounded-2xl bg-plum/60 px-4 py-2.5 text-xs text-mauve">
                <summary className="cursor-pointer font-medium text-ink">
                  Notes on {step.result.notes.length} title{step.result.notes.length === 1 ? "" : "s"}
                </summary>
                <ul className="mt-2 max-h-48 list-disc overflow-y-auto pl-5">
                  {step.result.notes.map((n, i) => (
                    <li key={`${n.title}-${i}`}>
                      <span className="text-ink">{n.title}</span>: {n.note}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            <button type="button" onClick={onClose} className={`${primaryButtonClass} self-start`}>
              Done
            </button>
          </>
        )}
      </div>
    </Sheet>
  );
}

function doneIsProblem(r: Done): boolean {
  return r.matching ? r.failed : r.summary.failed > 0;
}

function Preview({
  step,
  matchOn,
  onMatchOn,
  onStart,
  onChooseAnother,
}: {
  step: Extract<Step, { kind: "preview" }>;
  matchOn: boolean;
  onMatchOn: (v: boolean) => void;
  onStart: () => void;
  onChooseAnother: () => void;
}) {
  const { plan } = step;
  const eligible = plan.entries.filter(needsMatching).length;
  return (
    <>
      <p className="text-sm text-ink">
        <span className="font-medium">{step.fileName}</span>: {plan.entries.length} to import
        {plan.duplicates > 0 && `, ${plan.duplicates} already in your library`}
        {plan.invalid.length > 0 && `, ${plan.invalid.length} invalid`}.
      </p>
      {plan.invalid.length > 0 && (
        <ul className="max-h-32 list-disc overflow-y-auto rounded-2xl bg-plum/60 py-2 pl-8 pr-3 text-xs text-mauve">
          {plan.invalid.slice(0, 8).map((i) => (
            <li key={i.position}>
              Entry {i.position}: {i.reason}
            </li>
          ))}
          {plan.invalid.length > 8 && <li>…and {plan.invalid.length - 8} more.</li>}
        </ul>
      )}
      {eligible > 0 && (
        <label className="flex min-h-10 items-start gap-3 rounded-2xl bg-plum/60 p-3 text-sm text-ink">
          <input
            type="checkbox"
            checked={matchOn}
            onChange={(e) => onMatchOn(e.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 accent-[#b8a7e8]"
          />
          <span>
            <span className="font-medium">Match posters and details automatically</span>
            <span className="mt-0.5 block text-xs text-mauve">
              Looks up {eligible} title{eligible === 1 ? "" : "s"} on TMDB and TVMaze (about a second each) and
              adds posters, years, genres and seasons. Only exact matches are applied automatically; you review
              the rest, and nothing is saved until you import.
            </span>
          </span>
        </label>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={plan.entries.length === 0} onClick={onStart} className={primaryButtonClass}>
          {plan.entries.length === 0
            ? "Nothing to import"
            : matchOn && eligible > 0
              ? `Match and import ${plan.entries.length} title${plan.entries.length === 1 ? "" : "s"}`
              : `Import ${plan.entries.length} title${plan.entries.length === 1 ? "" : "s"}`}
        </button>
        <button type="button" onClick={onChooseAnother} className={ghostButtonClass}>
          Choose another file
        </button>
      </div>
    </>
  );
}

function Review({
  step,
  onPick,
  onImport,
  onCancel,
}: {
  step: Extract<Step, { kind: "review" }>;
  onPick: (index: number, pick: import("@/lib/search").SearchResult | null) => void;
  onImport: () => void;
  onCancel: () => void;
}) {
  const autoCount = step.resolutions.filter((r) => r.status === "matched").length;
  const reviewIdx = step.resolutions.flatMap((r, i) => (r.status === "review" ? [i] : []));
  const chosen = reviewIdx.filter((i) => step.picks[i]).length;
  return (
    <>
      <Notice tone="info">
        {autoCount} matched automatically. {reviewIdx.length} need{reviewIdx.length === 1 ? "s" : ""} your
        review: pick the right one, or leave it as “Keep manual”. Nothing is saved yet.
      </Notice>
      <ul className="flex max-h-[45vh] flex-col gap-3 overflow-y-auto pr-1" aria-label="Titles to review">
        {reviewIdx.map((i) => {
          const entry = step.plan.entries[i];
          const res = step.resolutions[i];
          if (res.status !== "review") return null;
          const pick = step.picks[i] ?? null;
          return (
            <li key={i} className="rounded-2xl bg-surface-2/60 p-3">
              <p className="text-sm font-semibold text-ink">
                {entry.title}
                <span className="ml-2 text-xs font-normal text-mauve">
                  {entry.kind === "movie" ? "Movie" : "TV"}
                  {entry.year ? ` · ${entry.year}` : ""} · from your file
                </span>
              </p>
              <div className="mt-2 flex flex-col gap-2">
                {res.candidates.map((c) => (
                  <CandidateRow
                    key={`${c.externalSource}:${c.externalId}`}
                    result={c}
                    selected={pick?.externalId === c.externalId && pick.externalSource === c.externalSource}
                    onSelect={() => onPick(i, c)}
                  />
                ))}
                <button
                  type="button"
                  aria-pressed={pick === null}
                  onClick={() => onPick(i, null)}
                  className={`min-h-10 rounded-2xl px-3 py-2 text-left text-sm transition focus-visible:outline-2 focus-visible:outline-lavender ${
                    pick === null ? "bg-lavender/15 text-ink ring-2 ring-inset ring-lavender" : "bg-plum/60 text-mauve hover:text-ink"
                  }`}
                >
                  Keep manual (no poster)
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onImport} className={primaryButtonClass}>
          Import ({chosen} of {reviewIdx.length} reviewed matched)
        </button>
        <button type="button" onClick={onCancel} className={ghostButtonClass}>
          Cancel
        </button>
      </div>
    </>
  );
}

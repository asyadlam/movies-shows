"use client";

import { useState } from "react";
import type { Season, Title } from "@/lib/types";
import {
  markSeasonComplete,
  markSeasonNotStarted,
  nextSeasonNumber,
  stepEpisodes,
  type SeasonPatch,
} from "@/lib/db";
import { seasonPercent } from "@/lib/library";
import { parseSeasonInput } from "@/lib/seasons";
import { chipLabel, chipState, chipTogglePatch, defaultSelectedSeason, selectedSeasonLine } from "@/lib/season-view";
import { PositionPanel } from "./PositionPanel";
import { ghostButtonClass, inputClass, Notice, primaryButtonClass } from "./form-bits";
import type { LibraryActions } from "./useLibrary";

const pillButton =
  "inline-flex min-h-10 items-center rounded-full px-3.5 text-xs font-medium ring-1 ring-inset transition focus-visible:outline-2 focus-visible:outline-lavender disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-8";
const softPill = `${pillButton} text-lavender ring-lavender/40 hover:bg-lavender/10`;
const stepperClass =
  "flex h-10 w-10 items-center justify-center rounded-full bg-surface text-lg leading-none text-ink transition hover:bg-surface-2 disabled:opacity-40 sm:h-8 sm:w-8";
const textButton =
  "min-h-10 text-xs font-medium text-lavender underline-offset-2 hover:underline disabled:opacity-40 sm:min-h-8";
const dangerPill = `${pillButton} text-mauve ring-mauve/40 hover:text-[#f3a8b8] hover:ring-[#f3a8b8]/50`;

interface SeasonsSectionProps {
  title: Title;
  seasons: Season[];
  /** Present only when signed in; without it the view is read-only (demo). */
  actions?: LibraryActions;
  pendingSeasonIds?: ReadonlySet<string>;
}

type Outcome = { ok: true } | { ok: false; error: string };

/**
 * Seasons of a TV title, kept simple: a row of season chips, ONLY the selected season below it
 * (stepper, bar, mark complete / reset), a one-row "I'm at…", and the rarely used tools
 * (refresh from TVMaze, add / remove a season) in a closed "Season options" disclosure.
 * Stored per-season verdicts and notes are not shown or edited here (they stay in the database and the export).
 */
export function SeasonsSection({ title, seasons, actions, pendingSeasonIds }: SeasonsSectionProps) {
  const [picked, setPicked] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshResult, setRefreshResult] = useState<{ ok: boolean; lines: string[] } | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [removing, setRemoving] = useState(false);
  const canRefresh = !!actions && title.externalSource === "tvmaze" && !!title.externalId;

  const ordered = [...seasons].sort((a, b) => a.seasonNumber - b.seasonNumber);
  // Fall back to the default when nothing is picked or the picked season was removed.
  const selectedNumber =
    picked != null && ordered.some((s) => s.seasonNumber === picked) ? picked : defaultSelectedSeason(ordered);
  const selected = ordered.find((s) => s.seasonNumber === selectedNumber) ?? null;
  const pending = selected ? (pendingSeasonIds?.has(selected.id) ?? false) : false;

  if (!actions && seasons.length === 0) return null;

  const patch = async (season: Season, p: SeasonPatch) => {
    if (!actions) return;
    setError(null);
    const result: Outcome = await actions.patchSeason(season.id, p);
    if (!result.ok) setError(`${result.error} Your change was undone.`);
  };

  const refresh = async () => {
    if (!actions || refreshing) return;
    setRefreshing(true);
    setRefreshResult(null);
    const result = await actions.refreshSeasons(title.id);
    setRefreshing(false);
    setRefreshResult(result.ok ? { ok: true, lines: result.messages } : { ok: false, lines: [result.error] });
  };

  const remove = async () => {
    if (!actions || !selected || removing) return;
    setRemoving(true);
    setError(null);
    const result = await actions.deleteSeason(selected.id);
    setRemoving(false);
    setConfirmRemove(false);
    if (!result.ok) setError(result.error);
  };

  return (
    <section className="border-t border-white/5 p-5 sm:p-7" aria-label="Seasons">
      <h3 className="mb-3 text-sm font-semibold text-ink">Seasons</h3>

      {seasons.length === 0 ? (
        <p className="text-sm text-mauve">No seasons yet.{actions ? " Add one, or refresh from TVMaze, under Season options." : ""}</p>
      ) : (
        <>
          <ul className="flex flex-wrap gap-2" aria-label="Season chips">
            {ordered.map((s) => (
              <SeasonChip
                key={s.id}
                season={s}
                selected={s.seasonNumber === selectedNumber}
                pending={pendingSeasonIds?.has(s.id) ?? false}
                onSelect={() => {
                  setPicked(s.seasonNumber);
                  setConfirmRemove(false);
                }}
                onToggle={actions ? () => void patch(s, chipTogglePatch(s)) : undefined}
              />
            ))}
          </ul>

          {selected && (
            <div className="mt-4 rounded-2xl bg-plum/60 p-3.5" data-testid="selected-season">
              <p className="text-sm font-semibold text-ink" aria-live="polite">
                {selectedSeasonLine(selected)}
              </p>
              <div className="mt-2 flex items-center gap-3">
                <div
                  className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={seasonPercent(selected)}
                  aria-label={`Season ${selected.seasonNumber} progress`}
                >
                  <div className="h-full rounded-full bg-lavender" style={{ width: `${seasonPercent(selected)}%` }} />
                </div>
                {actions && (
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      className={stepperClass}
                      aria-label={`Season ${selected.seasonNumber}: one episode fewer`}
                      disabled={pending || selected.episodesWatched <= 0}
                      onClick={() => void patch(selected, stepEpisodes(selected, -1))}
                    >
                      −
                    </button>
                    <button
                      type="button"
                      className={stepperClass}
                      aria-label={`Season ${selected.seasonNumber}: one episode more`}
                      disabled={
                        pending || (selected.episodesTotal != null && selected.episodesWatched >= selected.episodesTotal)
                      }
                      onClick={() => void patch(selected, stepEpisodes(selected, 1))}
                    >
                      +
                    </button>
                  </div>
                )}
              </div>
              {selected.episodesTotal == null && (
                <p className="mt-1.5 text-xs text-mauve/80">Episode count not announced yet.</p>
              )}
              {actions && (
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                  {chipState(selected) !== "complete" && (
                    <button type="button" disabled={pending} onClick={() => void patch(selected, markSeasonComplete(selected))} className={textButton}>
                      Mark season complete
                    </button>
                  )}
                  {chipState(selected) !== "not-started" && (
                    <button type="button" disabled={pending} onClick={() => void patch(selected, markSeasonNotStarted())} className={textButton}>
                      Reset season
                    </button>
                  )}
                </div>
              )}
              {pending && (
                <p role="status" className="mt-1 text-xs text-mauve">
                  Saving…
                </p>
              )}
            </div>
          )}

          {actions && <PositionPanel title={title} seasons={seasons} actions={actions} onApplied={setPicked} />}
        </>
      )}

      {error && (
        <div className="mt-3">
          <Notice>{error}</Notice>
        </div>
      )}

      {actions && (
        <details className="mt-4 rounded-2xl bg-plum/40 p-3 text-sm" data-testid="season-options">
          <summary className="cursor-pointer text-xs font-medium text-mauve hover:text-ink">Season options</summary>
          <div className="mt-3 flex flex-wrap gap-2">
            {canRefresh && (
              <button type="button" onClick={() => void refresh()} disabled={refreshing} className={softPill}>
                {refreshing ? "Checking TVMaze…" : "Refresh seasons from TVMaze"}
              </button>
            )}
            <button type="button" onClick={() => setAdding((v) => !v)} aria-expanded={adding} className={softPill}>
              Add a season
            </button>
            {selected && !confirmRemove && (
              <button type="button" disabled={pending} onClick={() => setConfirmRemove(true)} className={dangerPill}>
                Remove Season {selected.seasonNumber}
              </button>
            )}
          </div>

          {refreshResult && (
            <div className="mt-3" data-testid="refresh-result">
              {refreshResult.ok ? (
                <Notice tone="info">
                  {refreshResult.lines.map((line) => (
                    <span key={line} className="block">
                      {line}
                    </span>
                  ))}
                </Notice>
              ) : (
                <Notice>{refreshResult.lines[0]}</Notice>
              )}
            </div>
          )}

          {adding && (
            <div className="mt-3">
              <AddSeasonForm
                seasons={seasons}
                onAdd={(s) => actions.addSeason(title.id, s)}
                onDone={() => setAdding(false)}
              />
            </div>
          )}

          {selected && confirmRemove && (
            <div
              role="alertdialog"
              aria-label={`Confirm remove season ${selected.seasonNumber}`}
              className="mt-3 rounded-2xl bg-surface p-3 ring-1 ring-inset ring-[#f3a8b8]/30"
            >
              <p className="text-xs text-ink">
                Remove Season {selected.seasonNumber} and its progress, verdict and note? This can&apos;t be undone.
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={removing}
                  onClick={() => void remove()}
                  className="min-h-10 rounded-full bg-[#f3a8b8] px-4 text-xs font-semibold text-plum transition hover:brightness-105 disabled:opacity-50 sm:min-h-8"
                >
                  {removing ? "Removing…" : "Yes, remove"}
                </button>
                <button type="button" disabled={removing} onClick={() => setConfirmRemove(false)} className={softPill}>
                  Cancel
                </button>
              </div>
            </div>
          )}
        </details>
      )}
    </section>
  );
}

/** One chip: tap to select; the small ✓ marks the whole season complete (or resets it when it already is). */
function SeasonChip({
  season,
  selected,
  pending,
  onSelect,
  onToggle,
}: {
  season: Season;
  selected: boolean;
  pending: boolean;
  onSelect: () => void;
  onToggle?: () => void;
}) {
  const state = chipState(season);
  const tone =
    state === "complete"
      ? "bg-lavender text-plum"
      : state === "in-progress"
        ? "bg-surface-2 text-ink"
        : "bg-surface text-mauve";
  return (
    <li
      className={`inline-flex items-stretch overflow-hidden rounded-full text-xs font-semibold transition ${tone} ${
        selected ? "ring-2 ring-lavender ring-offset-2 ring-offset-[#1b1628]" : "ring-1 ring-inset ring-white/10"
      }`}
      data-testid={`season-chip-${season.seasonNumber}`}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        aria-label={`Season ${season.seasonNumber}${state === "complete" ? ", complete" : ""}`}
        className="min-h-10 px-3.5 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-lavender sm:min-h-8"
      >
        {chipLabel(season)}
      </button>
      {onToggle && (
        <button
          type="button"
          onClick={onToggle}
          disabled={pending}
          aria-label={
            state === "complete"
              ? `Season ${season.seasonNumber} is complete — tap to reset it`
              : `Mark season ${season.seasonNumber} complete`
          }
          title={state === "complete" ? "Reset season" : "Mark season complete"}
          className="min-h-10 border-l border-black/15 px-2.5 opacity-80 transition hover:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-lavender disabled:opacity-40 sm:min-h-8"
        >
          {state === "complete" ? "↺" : "✓"}
        </button>
      )}
    </li>
  );
}

function AddSeasonForm({
  seasons,
  onAdd,
  onDone,
}: {
  seasons: Season[];
  onAdd: (s: { seasonNumber: number; episodesTotal: number | null }) => Promise<{ ok: true } | { ok: false; error: string }>;
  onDone: () => void;
}) {
  const [numberText, setNumberText] = useState(() => String(nextSeasonNumber(seasons)));
  const [totalText, setTotalText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (busy) return;
    const parsed = parseSeasonInput(numberText, totalText, seasons);
    if (!parsed.ok) return setError(parsed.error);
    setBusy(true);
    setError(null);
    const result = await onAdd({ seasonNumber: parsed.seasonNumber, episodesTotal: parsed.episodesTotal });
    setBusy(false);
    if (result.ok) onDone();
    else setError(result.error);
  };

  return (
    <form
      className="mb-3 grid gap-3 rounded-2xl bg-plum/60 p-3.5"
      aria-label="Add a season"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1 text-xs text-mauve">
          Season number
          <input
            inputMode="numeric"
            value={numberText}
            onChange={(e) => setNumberText(e.target.value)}
            disabled={busy}
            className={inputClass}
          />
        </label>
        <label className="grid gap-1 text-xs text-mauve">
          Episodes (optional)
          <input
            inputMode="numeric"
            value={totalText}
            onChange={(e) => setTotalText(e.target.value)}
            disabled={busy}
            placeholder="Unknown"
            className={inputClass}
          />
        </label>
      </div>
      {error && <Notice>{error}</Notice>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={primaryButtonClass}>
          {busy ? "Adding…" : "Add season"}
        </button>
        <button type="button" disabled={busy} onClick={onDone} className={ghostButtonClass}>
          Cancel
        </button>
      </div>
    </form>
  );
}

"use client";

import { useState } from "react";
import type { Season, Title, Verdict } from "@/lib/types";
import {
  markSeasonComplete,
  markSeasonNotStarted,
  nextSeasonNumber,
  stepEpisodes,
  toggleSeasonWatched,
  type SeasonPatch,
} from "@/lib/db";
import { seasonPercent, VERDICT_LABELS } from "@/lib/library";
import { parseSeasonInput } from "@/lib/seasons";
import { VerdictBadge } from "./badges";
import { PositionPanel } from "./PositionPanel";
import { ghostButtonClass, inputClass, Notice, primaryButtonClass } from "./form-bits";
import type { LibraryActions } from "./useLibrary";

const VERDICT_OPTIONS: (Verdict | "")[] = ["", "favorite", "liked", "didnt-like"];

const pillButton =
  "inline-flex min-h-10 items-center rounded-full px-3.5 text-xs font-medium ring-1 ring-inset transition focus-visible:outline-2 focus-visible:outline-lavender disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-8";
const softPill = `${pillButton} text-lavender ring-lavender/40 hover:bg-lavender/10`;
const dangerPill = `${pillButton} text-mauve ring-mauve/40 hover:text-[#f3a8b8] hover:ring-[#f3a8b8]/50`;

interface SeasonsSectionProps {
  title: Title;
  seasons: Season[];
  /** Present only when signed in; without it the list is read-only (demo). */
  actions?: LibraryActions;
  pendingSeasonIds?: ReadonlySet<string>;
}

/** Seasons of a TV title: progress, per-season controls, add / remove, refresh from TVMaze. */
export function SeasonsSection({ title, seasons, actions, pendingSeasonIds }: SeasonsSectionProps) {
  const [refreshing, setRefreshing] = useState(false);
  const [refreshResult, setRefreshResult] = useState<{ ok: boolean; lines: string[] } | null>(null);
  const [adding, setAdding] = useState(false);
  const canRefresh = !!actions && title.externalSource === "tvmaze" && !!title.externalId;

  if (!actions && seasons.length === 0) return null;

  const refresh = async () => {
    if (!actions || refreshing) return;
    setRefreshing(true);
    setRefreshResult(null);
    const result = await actions.refreshSeasons(title.id);
    setRefreshing(false);
    setRefreshResult(result.ok ? { ok: true, lines: result.messages } : { ok: false, lines: [result.error] });
  };

  return (
    <section className="border-t border-white/5 p-5 sm:p-7" aria-label="Seasons">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink">Seasons</h3>
        {actions && (
          <div className="flex flex-wrap gap-2">
            {canRefresh && (
              <button type="button" onClick={() => void refresh()} disabled={refreshing} className={softPill}>
                {refreshing ? "Checking TVMaze…" : "Refresh seasons from TVMaze"}
              </button>
            )}
            <button type="button" onClick={() => setAdding((v) => !v)} aria-expanded={adding} className={softPill}>
              Add a season
            </button>
          </div>
        )}
      </div>

      {refreshResult && (
        <div className="mb-3" data-testid="refresh-result">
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

      {actions && seasons.length > 0 && <PositionPanel title={title} seasons={seasons} actions={actions} />}

      {actions && adding && (
        <AddSeasonForm
          seasons={seasons}
          onAdd={(s) => actions.addSeason(title.id, s)}
          onDone={() => setAdding(false)}
        />
      )}

      {seasons.length === 0 ? (
        <p className="text-sm text-mauve">No seasons yet. Add one, or refresh from TVMaze.</p>
      ) : (
        <ul className="grid gap-3">
          {seasons.map((s) => (
            <SeasonRow
              key={s.id}
              season={s}
              onPatch={actions ? (patch) => actions.patchSeason(s.id, patch) : undefined}
              onDelete={actions ? () => actions.deleteSeason(s.id) : undefined}
              pending={pendingSeasonIds?.has(s.id) ?? false}
            />
          ))}
        </ul>
      )}
    </section>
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

function SeasonRow({
  season,
  onPatch,
  onDelete,
  pending,
}: {
  season: Season;
  /** Undefined = read-only (demo). */
  onPatch?: (patch: SeasonPatch) => Promise<{ ok: true } | { ok: false; error: string }>;
  onDelete?: () => Promise<{ ok: true } | { ok: false; error: string }>;
  pending: boolean;
}) {
  const pct = seasonPercent(season);
  const total = season.episodesTotal == null ? "?" : String(season.episodesTotal);
  const state = season.watched
    ? "Watched"
    : season.episodesWatched > 0
      ? "In progress"
      : season.episodesTotal == null
        ? "Upcoming"
        : "Not started";
  const [error, setError] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [showEpisodes, setShowEpisodes] = useState(false);
  const [removing, setRemoving] = useState(false);
  const noteText = noteDraft ?? season.note ?? "";

  const run = async (patch: SeasonPatch) => {
    if (!onPatch || pending) return;
    setError(null);
    const result = await onPatch(patch);
    if (!result.ok) setError(`${result.error} Your change was undone.`);
  };

  const saveNote = async () => {
    if (noteDraft === null) return;
    const next = noteDraft.trim() || null;
    setNoteDraft(null);
    if (next !== (season.note ?? null)) await run({ note: next });
  };

  const remove = async () => {
    if (!onDelete || removing) return;
    setRemoving(true);
    setError(null);
    const result = await onDelete();
    setRemoving(false);
    if (!result.ok) {
      setError(result.error);
      setConfirmRemove(false);
    }
  };

  const isComplete = season.watched && (season.episodesTotal == null || season.episodesWatched >= season.episodesTotal);
  const isNotStarted = !season.watched && season.episodesWatched === 0;

  const stepper =
    "flex h-10 w-10 items-center justify-center rounded-full bg-surface text-lg leading-none text-ink transition hover:bg-surface-2 disabled:opacity-40 sm:h-8 sm:w-8";

  return (
    <li className="rounded-2xl bg-plum/60 p-3.5" data-testid={`season-${season.seasonNumber}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-ink">Season {season.seasonNumber}</span>
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
              season.watched ? "bg-lavender/20 text-lavender" : "bg-mauve/15 text-mauve"
            }`}
          >
            {state}
          </span>
        </div>
        <VerdictBadge verdict={season.verdict} />
      </div>
      <div className="mt-2 flex items-center gap-3">
        <div
          className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          aria-label={`Season ${season.seasonNumber} progress`}
        >
          <div className="h-full rounded-full bg-lavender" style={{ width: `${pct}%` }} />
        </div>
        <span className="w-24 shrink-0 text-right text-xs text-mauve">
          {season.episodesWatched} / {total} eps
        </span>
      </div>
      {season.episodesTotal == null && (
        <p className="mt-1.5 text-xs text-mauve/80">Episode count not announced yet.</p>
      )}

      {onPatch ? (
        <div className="mt-3 grid gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={stepper}
              aria-label={`Season ${season.seasonNumber}: one episode fewer`}
              disabled={pending || season.episodesWatched <= 0}
              onClick={() => void run(stepEpisodes(season, -1))}
            >
              −
            </button>
            <span className="min-w-14 text-center text-sm text-ink" aria-live="polite">
              {season.episodesWatched} ep{season.episodesWatched === 1 ? "" : "s"}
            </span>
            <button
              type="button"
              className={stepper}
              aria-label={`Season ${season.seasonNumber}: one episode more`}
              disabled={pending || (season.episodesTotal != null && season.episodesWatched >= season.episodesTotal)}
              onClick={() => void run(stepEpisodes(season, 1))}
            >
              +
            </button>
            <label className="ml-1 flex min-h-10 items-center gap-2 text-xs text-mauve sm:min-h-0">
              <input
                type="checkbox"
                role="switch"
                checked={season.watched}
                disabled={pending}
                onChange={() => void run(toggleSeasonWatched(season))}
                className="h-5 w-5 accent-[#b8a7e8] sm:h-4 sm:w-4"
              />
              Season watched
            </label>
            <label className="flex items-center gap-2 text-xs text-mauve sm:ml-auto">
              <span className="sr-only sm:not-sr-only">Verdict</span>
              <select
                aria-label={`Season ${season.seasonNumber} verdict`}
                value={season.verdict ?? ""}
                disabled={pending}
                onChange={(e) => void run({ verdict: (e.target.value || null) as Verdict | null })}
                className="min-h-10 rounded-full bg-surface px-3 py-1.5 text-xs text-ink outline-none ring-1 ring-transparent focus:ring-lavender/60 sm:min-h-0"
              >
                {VERDICT_OPTIONS.map((v) => (
                  <option key={v || "none"} value={v}>
                    {v ? VERDICT_LABELS[v] : "No verdict"}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {showEpisodes && season.episodesTotal != null && (
            <div
              role="group"
              aria-label={`Season ${season.seasonNumber} episodes`}
              className="grid grid-cols-6 gap-1.5 sm:grid-cols-10"
            >
              {Array.from({ length: season.episodesTotal }, (_, i) => i + 1).map((n) => {
                const done = n <= season.episodesWatched;
                return (
                  <button
                    key={n}
                    type="button"
                    disabled={pending}
                    aria-pressed={done}
                    aria-label={`Season ${season.seasonNumber} episode ${n}`}
                    onClick={() =>
                      // Tapping the last finished episode again steps back one.
                      void run(
                        stepEpisodes(season, (n === season.episodesWatched ? n - 1 : n) - season.episodesWatched),
                      )
                    }
                    className={`min-h-10 rounded-xl text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-lavender disabled:opacity-50 sm:min-h-8 ${
                      done ? "bg-lavender text-plum" : "bg-surface text-mauve hover:text-ink"
                    }`}
                  >
                    {n}
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {season.episodesTotal != null && season.episodesTotal > 0 && season.episodesTotal <= 60 && (
              <button
                type="button"
                aria-expanded={showEpisodes}
                onClick={() => setShowEpisodes((v) => !v)}
                className={softPill}
              >
                {showEpisodes ? "Hide episodes" : "Pick episode"}
              </button>
            )}
            {!isComplete && (
              <button
                type="button"
                disabled={pending}
                onClick={() => void run(markSeasonComplete(season))}
                className={softPill}
              >
                Mark season complete
              </button>
            )}
            {!isNotStarted && (
              <button
                type="button"
                disabled={pending}
                onClick={() => void run(markSeasonNotStarted())}
                className={softPill}
              >
                Mark season not started
              </button>
            )}
            {onDelete && !confirmRemove && (
              <button type="button" disabled={pending} onClick={() => setConfirmRemove(true)} className={dangerPill}>
                Remove season
              </button>
            )}
          </div>

          {onDelete && confirmRemove && (
            <div role="alertdialog" aria-label={`Confirm remove season ${season.seasonNumber}`} className="rounded-2xl bg-surface p-3 ring-1 ring-inset ring-[#f3a8b8]/30">
              <p className="text-xs text-ink">
                Remove Season {season.seasonNumber} and its progress, verdict and note? This can&apos;t be undone.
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

          <input
            aria-label={`Season ${season.seasonNumber} note`}
            value={noteText}
            disabled={pending}
            onChange={(e) => setNoteDraft(e.target.value)}
            onBlur={() => void saveNote()}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                (e.target as HTMLInputElement).blur();
              }
            }}
            placeholder="Note for this season (saves when you click away)"
            className={`${inputClass} !py-2.5 text-xs sm:!py-2`}
          />
          {pending && (
            <p role="status" className="text-xs text-mauve">
              Saving…
            </p>
          )}
          {error && <Notice>{error}</Notice>}
        </div>
      ) : (
        season.note && <p className="mt-1.5 text-xs text-ink/80">{season.note}</p>
      )}
    </li>
  );
}

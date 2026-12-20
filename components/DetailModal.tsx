"use client";

import { useState } from "react";
import type { Season, Title, Verdict } from "@/lib/types";
import { editsFromTitle, stepEpisodes, toggleSeasonWatched, type SeasonPatch, type TitleEdits } from "@/lib/db";
import { formatDate, seasonPercent, STATUS_LABELS, VERDICT_LABELS } from "@/lib/library";
import { Poster } from "./Poster";
import { Sheet } from "./Sheet";
import { GenreChip, KindLabel, NextUpPin, StarRating, VerdictBadge } from "./badges";
import { ghostButtonClass, inputClass, Notice, primaryButtonClass } from "./form-bits";
import { TitleFields } from "./TitleFields";
import type { LibraryActions } from "./useLibrary";

interface DetailModalProps {
  title: Title;
  seasons: Season[];
  /** Present only when signed in; without it the view is read-only (demo). */
  actions?: LibraryActions;
  pendingSeasonIds?: ReadonlySet<string>;
  onClose: () => void;
}

type Mode = "view" | "edit" | "confirm-delete";

/**
 * Title detail view, shown in the shared Sheet (bottom sheet on phones,
 * centered modal on desktop; closes on Escape or backdrop tap).
 * Signed in, it can edit the title, adjust season progress and delete.
 */
export function DetailModal({ title, seasons, actions, pendingSeasonIds, onClose }: DetailModalProps) {
  const headingId = `detail-${title.id}`;
  const watchedOn = formatDate(title.dateWatched);
  const [mode, setMode] = useState<Mode>("view");
  const [draft, setDraft] = useState<TitleEdits>(() => editsFromTitle(title));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startEdit = () => {
    setDraft(editsFromTitle(title));
    setError(null);
    setMode("edit");
  };

  const save = async () => {
    if (!actions || busy) return;
    setBusy(true);
    setError(null);
    const result = await actions.saveTitle(title.id, draft);
    setBusy(false);
    if (result.ok) setMode("view");
    else setError(`${result.error} Your changes were not saved.`);
  };

  const remove = async () => {
    if (!actions || busy) return;
    setBusy(true);
    setError(null);
    const result = await actions.deleteTitle(title.id);
    setBusy(false);
    if (result.ok) onClose();
    else {
      setError(result.error);
      setMode("view");
    }
  };

  return (
    <Sheet labelledBy={headingId} onClose={onClose}>
      <div className="grid gap-6 p-5 pt-3 sm:grid-cols-[minmax(0,240px)_1fr] sm:p-7">
        <div className="mx-auto w-48 sm:w-full">
          <Poster src={title.posterUrl} title={title.title} sizes="(min-width: 640px) 240px, 192px" priority />
          {title.posterSource && (
            <p className="mt-2 text-center text-[11px] text-mauve/80">Poster: {title.posterSource}</p>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <KindLabel kind={title.kind} />
              {title.year != null && <span className="text-xs text-mauve">· {title.year}</span>}
              {title.nextUp && <NextUpPin />}
            </div>
            <h2 id={headingId} className="mt-1 pr-10 text-2xl font-semibold text-ink sm:text-3xl">
              {title.title}
            </h2>
          </div>

          {mode === "edit" ? (
            <form
              className="flex flex-col gap-5"
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
            >
              <TitleFields
                idPrefix="edit"
                value={draft}
                onChange={(patch) => setDraft((d) => ({ ...d, ...patch }))}
                disabled={busy}
              />
              {error && <Notice>{error}</Notice>}
              <div className="flex flex-wrap gap-2">
                <button type="submit" disabled={busy} className={primaryButtonClass}>
                  {busy ? "Saving…" : "Save changes"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setError(null);
                    setMode("view");
                  }}
                  className={ghostButtonClass}
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-plum px-3 py-1 text-xs font-medium text-ink">
                  {STATUS_LABELS[title.status]}
                </span>
                <VerdictBadge verdict={title.verdict} />
                <StarRating rating={title.rating} size="md" />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {title.genres.map((g) => (
                  <GenreChip key={g} genre={g} />
                ))}
              </div>

              {title.summary && <p className="text-sm leading-relaxed text-ink/90">{title.summary}</p>}

              <dl className="grid gap-3 text-sm">
                <div>
                  <dt className="text-xs text-mauve">Date watched</dt>
                  <dd className="text-ink">{watchedOn ?? "Not yet"}</dd>
                </div>
                {title.notes && (
                  <div>
                    <dt className="text-xs text-mauve">My notes</dt>
                    <dd className="rounded-2xl bg-plum/60 p-3 text-ink/90">{title.notes}</dd>
                  </div>
                )}
              </dl>

              {actions && mode === "view" && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <button type="button" onClick={startEdit} className={ghostButtonClass}>
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setMode("confirm-delete");
                    }}
                    className="rounded-full px-4 py-2 text-sm font-medium text-mauve ring-1 ring-inset ring-mauve/40 transition hover:text-[#f3a8b8] hover:ring-[#f3a8b8]/50 focus-visible:outline-2 focus-visible:outline-lavender"
                  >
                    Delete
                  </button>
                </div>
              )}

              {actions && mode === "confirm-delete" && (
                <div role="alertdialog" aria-label="Confirm delete" className="rounded-2xl bg-plum/70 p-4 ring-1 ring-inset ring-[#f3a8b8]/30">
                  <p className="text-sm text-ink">
                    Delete “{title.title}”{title.kind === "tv" && seasons.length > 0 ? " and its seasons" : ""}? This
                    can&apos;t be undone.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void remove()}
                      className="rounded-full bg-[#f3a8b8] px-5 py-2.5 text-sm font-semibold text-plum transition hover:brightness-105 disabled:opacity-50"
                    >
                      {busy ? "Deleting…" : "Yes, delete"}
                    </button>
                    <button type="button" disabled={busy} onClick={() => setMode("view")} className={ghostButtonClass}>
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {error && mode === "view" && <Notice>{error}</Notice>}
            </>
          )}
        </div>
      </div>

      {title.kind === "tv" && seasons.length > 0 && (
        <section className="border-t border-white/5 p-5 sm:p-7" aria-label="Seasons">
          <h3 className="mb-3 text-sm font-semibold text-ink">Seasons</h3>
          <ul className="grid gap-3">
            {seasons.map((s) => (
              <SeasonRow
                key={s.id}
                season={s}
                onPatch={actions ? (patch) => actions.patchSeason(s.id, patch) : undefined}
                pending={pendingSeasonIds?.has(s.id) ?? false}
              />
            ))}
          </ul>
        </section>
      )}
    </Sheet>
  );
}

const VERDICT_OPTIONS: (Verdict | "")[] = ["", "favorite", "liked", "didnt-like"];

function SeasonRow({
  season,
  onPatch,
  pending,
}: {
  season: Season;
  /** Undefined = read-only (demo). */
  onPatch?: (patch: SeasonPatch) => Promise<{ ok: true } | { ok: false; error: string }>;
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

  const stepper = "flex h-8 w-8 items-center justify-center rounded-full bg-surface text-lg leading-none text-ink transition hover:bg-surface-2 disabled:opacity-40";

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
            <label className="ml-1 flex items-center gap-2 text-xs text-mauve">
              <input
                type="checkbox"
                role="switch"
                checked={season.watched}
                disabled={pending}
                onChange={() => void run(toggleSeasonWatched(season))}
                className="h-4 w-4 accent-[#b8a7e8]"
              />
              Season watched
            </label>
            <label className="ml-auto flex items-center gap-2 text-xs text-mauve">
              <span className="sr-only sm:not-sr-only">Verdict</span>
              <select
                aria-label={`Season ${season.seasonNumber} verdict`}
                value={season.verdict ?? ""}
                disabled={pending}
                onChange={(e) => void run({ verdict: (e.target.value || null) as Verdict | null })}
                className="rounded-full bg-surface px-3 py-1.5 text-xs text-ink outline-none ring-1 ring-transparent focus:ring-lavender/60"
              >
                {VERDICT_OPTIONS.map((v) => (
                  <option key={v || "none"} value={v}>
                    {v ? VERDICT_LABELS[v] : "No verdict"}
                  </option>
                ))}
              </select>
            </label>
          </div>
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
            className={`${inputClass} !py-2 text-xs`}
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

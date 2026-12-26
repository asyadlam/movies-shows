"use client";

import { useState } from "react";
import type { Season, Title, WatchStatus } from "@/lib/types";
import { editsForStatus, editsFromTitle, localDateIso, type TitleEdits } from "@/lib/db";
import { formatDate, STATUS_LABELS } from "@/lib/library";
import { seasonsPositionLabel } from "@/lib/position";
import { Poster } from "./Poster";
import { Sheet } from "./Sheet";
import { GenreChip, KindLabel, NextUpPin, StarRating, VerdictBadge } from "./badges";
import { ghostButtonClass, Notice, primaryButtonClass } from "./form-bits";
import { TitleFields } from "./TitleFields";
import { languageColumnsEnabled, originalLine } from "@/lib/language";
import { describeUpcoming, type UpcomingItem } from "@/lib/upcoming";
import { AddSeasonButton } from "./ComingSoon";
import { EnrichPanel } from "./EnrichPanel";
import { QuickStatusButtons } from "./QuickStatus";
import { SeasonsSection } from "./SeasonsSection";
import type { LibraryActions } from "./useLibrary";

interface DetailModalProps {
  title: Title;
  seasons: Season[];
  /** Present only when signed in; without it the view is read-only (demo). */
  actions?: LibraryActions;
  pendingSeasonIds?: ReadonlySet<string>;
  /** Something coming for this show (signed in, TVMaze shows only). */
  upcoming?: UpcomingItem | null;
  today?: string;
  onClose: () => void;
}

type Mode = "view" | "edit" | "confirm-delete";

/**
 * Title detail view, shown in the shared Sheet (bottom sheet on phones,
 * centered modal on desktop; closes on Escape or backdrop tap).
 * Signed in, it can edit the title, adjust season progress and delete.
 */
export function DetailModal({ title, seasons, actions, pendingSeasonIds, upcoming = null, today = "", onClose }: DetailModalProps) {
  const headingId = `detail-${title.id}`;
  const watchedOn = formatDate(title.dateWatched);
  const [mode, setMode] = useState<Mode>("view");
  const [draft, setDraft] = useState<TitleEdits>(() => editsFromTitle(title));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const position = title.kind === "tv" ? seasonsPositionLabel(seasons) : null;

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

  const quickStatus = async (next: WatchStatus) => {
    if (!actions || busy) return;
    setBusy(true);
    setError(null);
    const result = await actions.saveTitle(title.id, editsForStatus(title, next, localDateIso()));
    setBusy(false);
    if (!result.ok) setError(`${result.error} Your changes were not saved.`);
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
            {originalLine(title) && (
              <p className="mt-0.5 text-sm text-mauve/80" data-testid="original-line">
                {originalLine(title)}
              </p>
            )}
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

              {position && (
                <p className="text-base font-semibold text-lavender" data-testid="position-label">
                  {position}
                </p>
              )}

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
                <QuickStatusButtons status={title.status} busy={busy} onChange={(n) => void quickStatus(n)} className="max-w-sm" />
              )}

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

              {actions && mode === "view" && (title.externalSource === "manual" || (languageColumnsEnabled() && !title.originalLanguage)) && (
                <EnrichPanel title={title} actions={actions} onDone={setInfo} languageOnly={title.externalSource !== "manual"} />
              )}

              {actions && upcoming && mode === "view" && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-lavender/10 p-3 ring-1 ring-inset ring-lavender/25" data-testid="upcoming-note">
                  <p className="text-sm font-medium text-lavender">{describeUpcoming(upcoming, today)}</p>
                  <AddSeasonButton
                    item={upcoming}
                    titleId={title.id}
                    actions={actions}
                    onResult={(m) => (m.tone === "error" ? setError(m.text) : setInfo(m.text))}
                  />
                </div>
              )}
              {info && mode === "view" && <Notice tone="info">{info}</Notice>}
              {error && mode === "view" && <Notice>{error}</Notice>}
            </>
          )}
        </div>
      </div>

      {title.kind === "tv" && (
        <SeasonsSection title={title} seasons={seasons} actions={actions} pendingSeasonIds={pendingSeasonIds} />
      )}
    </Sheet>
  );
}

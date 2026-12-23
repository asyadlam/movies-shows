"use client";

import { useState } from "react";
import type { Title } from "@/lib/types";
import { describeUpcoming, type UpcomingItem } from "@/lib/upcoming";
import { Poster } from "./Poster";
import { ghostButtonClass, Notice } from "./form-bits";
import type { LibraryActions } from "./useLibrary";
import type { UpcomingState } from "./useUpcoming";

/** "Add Season N to my library" — the existing Refresh-from-TVMaze merge (never touches progress, verdicts or notes). */
export function AddSeasonButton({
  item,
  titleId,
  actions,
  onResult,
  className = "",
}: {
  item: UpcomingItem;
  titleId: string;
  actions: LibraryActions;
  onResult?: (message: { tone: "info" | "error"; text: string }) => void;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  if (item.kind !== "new-season" || item.inLibrary) return null;
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        const res = await actions.refreshSeasons(titleId);
        setBusy(false);
        onResult?.(
          res.ok
            ? { tone: "info", text: res.messages.join(". ") + "." }
            : { tone: "error", text: res.error },
        );
      }}
      className={`${ghostButtonClass} ${className}`}
    >
      {busy ? "Adding…" : `Add Season ${item.seasonNumber} to my library`}
    </button>
  );
}

/**
 * "Coming soon": tracked (TVMaze) shows with a new season or new episodes on the way, soonest first.
 * Shows nothing at all when no show in the library can be tracked.
 */
export function ComingSoon({
  state,
  titles,
  today,
  actions,
  onOpen,
}: {
  state: UpcomingState;
  titles: Title[];
  today: string;
  actions: LibraryActions;
  onOpen: (id: string) => void;
}) {
  const [note, setNote] = useState<{ tone: "info" | "error"; text: string } | null>(null);
  if (state.tracked === 0) return null;
  const byId = new Map(titles.map((t) => [t.id, t]));

  return (
    <section aria-labelledby="coming-soon-heading" className="rounded-3xl bg-surface p-4 sm:p-5" data-testid="coming-soon">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="coming-soon-heading" className="text-lg font-semibold text-ink">
          Coming soon
        </h2>
        <div className="flex items-center gap-3">
          {state.checking && state.slow && (
            <span role="status" className="text-xs text-mauve">
              Checking for new seasons…
            </span>
          )}
          <button type="button" onClick={state.check} disabled={state.checking} className={ghostButtonClass}>
            Check for new seasons
          </button>
        </div>
      </div>

      {state.failed > 0 && !state.checking && (
        <p className="mt-2 text-xs text-mauve">
          Couldn&apos;t check {state.failed} show{state.failed === 1 ? "" : "s"} just now; try again in a moment.
        </p>
      )}
      {note && (
        <div className="mt-3">
          <Notice tone={note.tone}>{note.text}</Notice>
        </div>
      )}

      {state.items.length > 0 ? (
        <ul className="mt-3 flex flex-col gap-2">
          {state.items.map((item) => {
            const title = byId.get(item.titleId);
            if (!title) return null;
            return (
              <li key={item.titleId} className="flex flex-wrap items-center gap-3 rounded-2xl bg-plum/60 p-2.5">
                <button
                  type="button"
                  onClick={() => onOpen(title.id)}
                  aria-label={`Open details for ${title.title}`}
                  className="flex min-w-[14rem] flex-1 items-center gap-3 rounded-xl text-left focus-visible:outline-2 focus-visible:outline-lavender"
                >
                  <div className="w-11 shrink-0">
                    <Poster src={title.posterUrl} title={title.title} sizes="44px" className="rounded-lg" />
                  </div>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-ink">{title.title}</span>
                    <span className="block text-sm text-lavender" data-testid="coming-soon-line">
                      {describeUpcoming(item, today)}
                    </span>
                  </span>
                </button>
                <AddSeasonButton item={item} titleId={title.id} actions={actions} onResult={setNote} className="w-full sm:w-auto" />
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-mauve">
          {state.checkedOnce && !state.checking
            ? "Nothing new on the way for the shows you track."
            : "Checking the shows you track for new seasons…"}
        </p>
      )}
    </section>
  );
}

"use client";

import { useCallback, useMemo, useState } from "react";
import type { Season, Title } from "@/lib/types";
import type { SeasonDraft } from "@/lib/search";
import { computeStats } from "@/lib/library";
import { buildLibraryEntry, isInLibrary, libraryKeys, type TitleDraft } from "@/lib/add-title";
import { DemoBadge } from "./badges";
import { StatsStrip } from "./StatsStrip";
import { Library } from "./Library";
import { AddTitleModal } from "./AddTitleModal";

interface TrackerAppProps {
  initialTitles: Title[];
  initialSeasons: Season[];
}

function newLocalId(): string {
  return `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Owns the library state for the session. Milestone 2: titles added through
 * search live in memory only (no localStorage or other browser storage) and
 * disappear on reload. Accounts and cloud saving arrive in Milestone 3.
 */
export function TrackerApp({ initialTitles, initialSeasons }: TrackerAppProps) {
  const [titles, setTitles] = useState<Title[]>(initialTitles);
  const [seasons, setSeasons] = useState<Season[]>(initialSeasons);
  const [addOpen, setAddOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const stats = useMemo(() => computeStats(titles, seasons), [titles, seasons]);
  const closeAdd = useCallback(() => setAddOpen(false), []);

  const handleAdd = useCallback(
    (draft: TitleDraft, seasonDrafts: SeasonDraft[]) => {
      if (isInLibrary(libraryKeys(titles), draft)) return;
      const entry = buildLibraryEntry(draft, seasonDrafts, {
        id: newLocalId(),
        createdAt: new Date().toISOString(),
      });
      setTitles((prev) => [...prev, entry.title]);
      setSeasons((prev) => [...prev, ...entry.seasons]);
      setAddOpen(false);
      setToast(`Added “${entry.title.title}” — preview only, not saved after you reload.`);
    },
    [titles],
  );

  return (
    <>
      <header className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
              Movies &amp; Shows Tracker
            </h1>
            <DemoBadge />
          </div>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-2 rounded-full bg-lavender px-5 py-2.5 text-sm font-semibold text-plum shadow-lg shadow-black/25 transition hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lavender"
          >
            <span aria-hidden="true" className="text-lg leading-none">
              +
            </span>
            Add a title
          </button>
        </div>
        <p
          role="note"
          className="rounded-2xl bg-lavender/10 px-4 py-3 text-sm text-ink/90 ring-1 ring-inset ring-lavender/25"
        >
          <strong className="font-semibold text-lavender">This is sample demo data.</strong>{" "}
          Ratings, notes and progress are made up to show the design. You can try adding titles
          from live search, but adds last only until you reload — sign-in and saving arrive in a
          later milestone.
        </p>
      </header>

      {toast && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-2xl bg-surface px-4 py-3 text-sm text-ink ring-1 ring-inset ring-lavender/30"
        >
          <span>{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="shrink-0 text-xs font-medium text-lavender hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      <StatsStrip stats={stats} />

      <Library titles={titles} seasons={seasons} />

      {addOpen && <AddTitleModal titles={titles} onAdd={handleAdd} onClose={closeAdd} />}
    </>
  );
}

"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import type { LibraryTab, Season, SortKey, Title, WatchStatus } from "@/lib/types";
import { editsForStatus, localDateIso } from "@/lib/db";
import {
  applyLibraryQuery,
  genreCounts,
  resolveGenre,
  filterByTab,
  SORT_LABELS,
  seasonsForTitle,
  TAB_LABELS,
} from "@/lib/library";
import { badgeFor, type UpcomingItem } from "@/lib/upcoming";
import { ComingSoon } from "./ComingSoon";
import type { UpcomingState } from "./useUpcoming";
import { languageCounts, resolveLanguage, type LanguageKey } from "@/lib/language";
import { GenreFilter } from "./GenreFilter";
import { LanguageFilter } from "./LanguageFilter";
import { TitleCard } from "./TitleCard";
import { DetailModal } from "./DetailModal";
import { ghostButtonClass, Notice, primaryButtonClass } from "./form-bits";
import type { LibraryActions, LibraryStatus } from "./useLibrary";

interface LibraryProps {
  titles: Title[];
  seasons: Season[];
  /** "demo": the labeled sample shelf (read-only). "cloud": the signed-in user's own library. */
  mode?: "demo" | "cloud";
  /** Loading state of the cloud library (ignored in demo mode). */
  status?: LibraryStatus;
  error?: string | null;
  onRetry?: () => void;
  /** Present only for the cloud library; enables edit / delete / season changes. */
  actions?: LibraryActions;
  pendingSeasonIds?: ReadonlySet<string>;
  /** Used by the empty state's button. */
  onAddClick?: () => void;
  /** Signed in only: new-season / upcoming-episode tracking for TVMaze shows. */
  upcoming?: UpcomingState;
}

const noopSubscribe = () => () => {};

const TABS = Object.keys(TAB_LABELS) as LibraryTab[];
const SORTS = Object.keys(SORT_LABELS) as SortKey[];

export function Library({
  titles,
  seasons,
  mode = "demo",
  status = "ready",
  error = null,
  onRetry,
  actions,
  pendingSeasonIds,
  onAddClick,
  upcoming,
}: LibraryProps) {
  const [tab, setTab] = useState<LibraryTab>("all");
  const [genre, setGenre] = useState<string | null>(null);
  const [language, setLanguage] = useState<LanguageKey | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("recent");
  const [openId, setOpenId] = useState<string | null>(null);
  const [quickBusy, setQuickBusy] = useState<ReadonlySet<string>>(new Set());
  const [quickNote, setQuickNote] = useState<{ tone: "info" | "error"; text: string } | null>(null);

  // Genres (with counts) among the titles in the current tab. A genre that vanishes (its last title
  // was edited or deleted, or the tab has none) falls back to "All genres".
  const genres = useMemo(() => genreCounts(filterByTab(titles, tab)), [titles, tab]);
  const activeGenre = resolveGenre(genre, genres);
  // Languages (with counts) among the titles in the current tab; empty (so no dropdown) until some title has a language.
  const languages = useMemo(() => languageCounts(filterByTab(titles, tab)), [titles, tab]);
  const activeLanguage = resolveLanguage(language, languages);
  const visible = useMemo(
    () => applyLibraryQuery(titles, { tab, genre: activeGenre, language: activeLanguage, query, sort }),
    [titles, tab, activeGenre, activeLanguage, query, sort],
  );

  const quickStatus = useCallback(
    async (title: Title, next: WatchStatus) => {
      if (!actions) return;
      setQuickNote(null);
      setQuickBusy((prev) => new Set(prev).add(title.id));
      const result = await actions.saveTitle(title.id, editsForStatus(title, next, localDateIso()));
      setQuickBusy((prev) => {
        const copy = new Set(prev);
        copy.delete(title.id);
        return copy;
      });
      setQuickNote(
        result.ok
          ? { tone: "info", text: `“${title.title}” is now ${next === "watched" ? "marked as watched" : "in Watching"}.` }
          : { tone: "error", text: `${result.error} “${title.title}” was not changed.` },
      );
    },
    [actions],
  );
  const tabCounts = useMemo(
    () => Object.fromEntries(TABS.map((t) => [t, filterByTab(titles, t).length])) as Record<LibraryTab, number>,
    [titles],
  );

  const upcomingById = useMemo(
    () => new Map<string, UpcomingItem>((upcoming?.items ?? []).map((i) => [i.titleId, i])),
    [upcoming?.items],
  );
  const today = useSyncExternalStore(noopSubscribe, () => localDateIso(), () => "");

  const openTitle = openId ? titles.find((t) => t.id === openId) ?? null : null;
  const closeDetail = useCallback(() => setOpenId(null), []);

  if (mode === "cloud" && (status === "idle" || status === "loading")) {
    return <LibrarySkeleton />;
  }
  if (mode === "cloud" && status === "error") {
    return (
      <section aria-label="Library" className="rounded-3xl bg-surface p-10 text-center">
        <p role="alert" className="text-ink">
          {error ?? "Couldn't load your library."}
        </p>
        {onRetry && (
          <button type="button" onClick={onRetry} className={`${ghostButtonClass} mt-4`}>
            Try again
          </button>
        )}
      </section>
    );
  }
  if (mode === "cloud" && titles.length === 0) {
    return (
      <section aria-label="Library" className="rounded-3xl bg-surface px-6 py-14 text-center">
        <p className="text-lg font-medium text-ink">Your library is empty — for now.</p>
        <p className="mx-auto mt-2 max-w-md text-sm text-mauve">
          Search for a movie or TV show and add it, or bring a list over with Import JSON.
        </p>
        {onAddClick && (
          <button type="button" onClick={onAddClick} className={`${primaryButtonClass} mt-5`}>
            Add a title
          </button>
        )}
      </section>
    );
  }

  return (
    <section aria-label="Library" className="flex flex-col gap-5">
      {mode === "cloud" && upcoming && actions && today && (
        <ComingSoon state={upcoming} titles={titles} today={today} actions={actions} onOpen={setOpenId} />
      )}

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Library sections"
        className="grid grid-cols-2 gap-1 rounded-3xl bg-surface p-1 sm:flex sm:rounded-full"
      >
        {TABS.map((t) => {
          const selected = t === tab;
          return (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setTab(t)}
              className={`rounded-full px-3 py-2 text-sm font-medium transition sm:shrink-0 sm:px-4 focus-visible:outline-2 focus-visible:outline-lavender ${
                selected ? "bg-lavender text-plum" : "text-mauve hover:text-ink"
              }`}
            >
              {TAB_LABELS[t]}
              <span className={`ml-1.5 text-xs ${selected ? "text-plum/70" : "text-mauve/70"}`}>
                {tabCounts[t]}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search + sort */}
      <div className="flex flex-col gap-3 sm:flex-row">
        <label className="relative flex-1">
          <span className="sr-only">Search library</span>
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
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search titles, notes, genres"
            className="w-full rounded-full bg-surface py-2.5 pl-10 pr-4 text-sm text-ink placeholder:text-mauve/70 outline-none ring-1 ring-transparent transition focus:ring-lavender/60"
          />
        </label>
        <label className="flex items-center gap-2 text-sm text-mauve">
          <span>Sort</span>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            className="rounded-full bg-surface px-4 py-2.5 text-sm text-ink outline-none ring-1 ring-transparent focus:ring-lavender/60"
          >
            {SORTS.map((s) => (
              <option key={s} value={s}>
                {SORT_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        <GenreFilter counts={genres} value={activeGenre} onChange={setGenre} />
        {languages.length > 0 && <LanguageFilter counts={languages} value={activeLanguage} onChange={setLanguage} />}
      </div>

      {quickNote && (
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1">
            <Notice tone={quickNote.tone}>{quickNote.text}</Notice>
          </div>
          <button
            type="button"
            onClick={() => setQuickNote(null)}
            className="min-h-10 shrink-0 text-xs font-medium text-lavender hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Grid */}
      {visible.length > 0 ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 lg:gap-5">
          {visible.map((t) => (
            <li key={t.id}>
              <TitleCard
                title={t}
                seasons={seasonsForTitle(seasons, t.id)}
                onOpen={setOpenId}
                onQuickStatus={actions ? quickStatus : undefined}
                quickBusy={quickBusy.has(t.id)}
                upcomingBadge={upcomingById.has(t.id) ? badgeFor(upcomingById.get(t.id) as UpcomingItem) : null}
              />
            </li>
          ))}
        </ul>
      ) : (
        <div className="rounded-3xl bg-surface p-10 text-center">
          <p className="text-ink" data-testid="empty-results">
            {tab === "favorites" && tabCounts.favorites === 0
              ? "No favorites yet. Mark a title as Favorite and it will live here."
              : "Nothing matches those filters."}
          </p>
          {!(tab === "favorites" && tabCounts.favorites === 0) && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setGenre(null);
                setLanguage(null);
              }}
              className="mt-3 text-sm font-medium text-lavender hover:underline"
            >
              Clear search and filters
            </button>
          )}
        </div>
      )}

      {openTitle && (
        <DetailModal
          title={openTitle}
          seasons={seasonsForTitle(seasons, openTitle.id)}
          actions={actions}
          pendingSeasonIds={pendingSeasonIds}
          upcoming={upcomingById.get(openTitle.id) ?? null}
          today={today}
          onClose={closeDetail}
        />
      )}
    </section>
  );
}

function LibrarySkeleton() {
  return (
    <section aria-label="Library" aria-busy="true" className="flex flex-col gap-5">
      <p role="status" className="text-sm text-mauve">
        Loading your library…
      </p>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 lg:gap-5" aria-hidden="true">
        {Array.from({ length: 8 }, (_, i) => (
          <li key={i} className="animate-pulse rounded-3xl bg-surface p-2.5">
            <div className="aspect-[2/3] w-full rounded-2xl bg-surface-2" />
            <div className="mt-3 h-3 w-2/3 rounded-full bg-surface-2" />
            <div className="mt-2 h-3 w-1/3 rounded-full bg-surface-2" />
          </li>
        ))}
      </ul>
    </section>
  );
}

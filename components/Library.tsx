"use client";

import { useCallback, useMemo, useState } from "react";
import type { LibraryTab, Season, SortKey, Title } from "@/lib/types";
import {
  applyLibraryQuery,
  deriveGenres,
  filterByTab,
  SORT_LABELS,
  seasonsForTitle,
  TAB_LABELS,
} from "@/lib/library";
import { TitleCard } from "./TitleCard";
import { DetailModal } from "./DetailModal";

interface LibraryProps {
  titles: Title[];
  seasons: Season[];
}

const TABS = Object.keys(TAB_LABELS) as LibraryTab[];
const SORTS = Object.keys(SORT_LABELS) as SortKey[];

export function Library({ titles, seasons }: LibraryProps) {
  const [tab, setTab] = useState<LibraryTab>("all");
  const [genre, setGenre] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("recent");
  const [openId, setOpenId] = useState<string | null>(null);

  const genres = useMemo(() => deriveGenres(titles), [titles]);
  const visible = useMemo(
    () => applyLibraryQuery(titles, { tab, genre, query, sort }),
    [titles, tab, genre, query, sort],
  );
  const tabCounts = useMemo(
    () => Object.fromEntries(TABS.map((t) => [t, filterByTab(titles, t).length])) as Record<LibraryTab, number>,
    [titles],
  );

  const openTitle = openId ? titles.find((t) => t.id === openId) ?? null : null;
  const closeDetail = useCallback(() => setOpenId(null), []);

  return (
    <section aria-label="Library" className="flex flex-col gap-5">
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
      </div>

      {/* Genre chips */}
      <div className="flex flex-wrap gap-2" aria-label="Filter by genre" role="group">
        <GenreFilterChip label="All genres" active={genre === null} onClick={() => setGenre(null)} />
        {genres.map((g) => (
          <GenreFilterChip
            key={g}
            label={g}
            active={genre === g}
            onClick={() => setGenre(genre === g ? null : g)}
          />
        ))}
      </div>

      {/* Grid */}
      {visible.length > 0 ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 lg:gap-5">
          {visible.map((t) => (
            <li key={t.id}>
              <TitleCard title={t} seasons={seasonsForTitle(seasons, t.id)} onOpen={setOpenId} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="rounded-3xl bg-surface p-10 text-center">
          <p className="text-ink">Nothing matches those filters.</p>
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setGenre(null);
            }}
            className="mt-3 text-sm font-medium text-lavender hover:underline"
          >
            Clear search and genre
          </button>
        </div>
      )}

      {openTitle && (
        <DetailModal
          title={openTitle}
          seasons={seasonsForTitle(seasons, openTitle.id)}
          onClose={closeDetail}
        />
      )}
    </section>
  );
}

function GenreFilterChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`rounded-full px-3 py-1.5 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-lavender ${
        active ? "bg-lavender text-plum" : "bg-mauve/15 text-mauve hover:bg-mauve/25 hover:text-ink"
      }`}
    >
      {label}
    </button>
  );
}

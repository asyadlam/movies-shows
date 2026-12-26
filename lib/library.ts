/**
 * Pure helpers for the library view: stats, filtering, searching, sorting.
 * No React, no I/O — easy to unit test and reuse once real data arrives.
 */
import { filterByLanguage, type LanguageKey } from "./language";
import type { LibraryTab, Season, SortKey, Title, Verdict, WatchStatus } from "./types";

export interface LibraryStats {
  titles: number;
  moviesWatched: number;
  tvShows: number;
  favorites: number;
  seasonsCompleted: number;
  wantToWatch: number;
  /** Mean star rating over rated titles only; null when nothing is rated. */
  averageRating: number | null;
  /** Titles with a dateWatched in `year`; null until the current year is known. */
  watchedThisYear: number | null;
}

/**
 * `year` is the current calendar year. It is passed in (rather than read here)
 * so the page can be prerendered and the number filled in on the client.
 */
export function computeStats(titles: Title[], seasons: Season[], year: number | null = null): LibraryStats {
  const rated = titles.filter((t) => t.rating != null);
  return {
    averageRating: rated.length ? rated.reduce((sum, t) => sum + (t.rating ?? 0), 0) / rated.length : null,
    watchedThisYear:
      year == null ? null : titles.filter((t) => t.dateWatched?.startsWith(`${year}-`)).length,
    titles: titles.length,
    moviesWatched: titles.filter((t) => t.kind === "movie" && t.status === "watched").length,
    tvShows: titles.filter((t) => t.kind === "tv").length,
    favorites: titles.filter((t) => t.verdict === "favorite").length,
    seasonsCompleted: seasons.filter((s) => s.watched).length,
    wantToWatch: titles.filter((t) => t.status === "want-to-watch").length,
  };
}

export function seasonsForTitle(seasons: Season[], titleId: string): Season[] {
  return seasons
    .filter((s) => s.titleId === titleId)
    .sort((a, b) => a.seasonNumber - b.seasonNumber);
}

/** Lowercase and strip accents so "amelie" matches "Amélie". */
export function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function filterByTab(titles: Title[], tab: LibraryTab): Title[] {
  switch (tab) {
    case "movies":
      return titles.filter((t) => t.kind === "movie");
    case "tv":
      return titles.filter((t) => t.kind === "tv");
    case "want":
      return titles.filter((t) => t.status === "want-to-watch");
    case "favorites":
      return titles.filter((t) => t.verdict === "favorite");
    default:
      return titles;
  }
}

export function filterByGenre(titles: Title[], genre: string | null): Title[] {
  if (!genre) return titles;
  return titles.filter((t) => t.genres.includes(genre));
}

/** Matches the query against title, notes, and genres. */
export function searchTitles(titles: Title[], query: string): Title[] {
  const q = normalizeText(query);
  if (!q) return titles;
  return titles.filter((t) => {
    const haystack = [t.title, t.notes ?? "", ...t.genres].map(normalizeText).join(" \u0000 ");
    return haystack.includes(q);
  });
}

function timeOf(iso: string): number {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : t;
}

export function sortTitles(titles: Title[], sort: SortKey): Title[] {
  const list = [...titles];
  switch (sort) {
    case "title":
      return list.sort((a, b) => a.title.localeCompare(b.title, "en", { sensitivity: "base" }));
    case "rating":
      return list.sort(
        (a, b) => (b.rating ?? -1) - (a.rating ?? -1) || a.title.localeCompare(b.title, "en"),
      );
    case "year":
      return list.sort(
        (a, b) => (b.year ?? -1) - (a.year ?? -1) || a.title.localeCompare(b.title, "en"),
      );
    default:
      // Real rows carry Postgres timestamps (variable fraction digits, +00:00), so compare as times.
      return list.sort((a, b) => timeOf(b.createdAt) - timeOf(a.createdAt));
  }
}

/** Stable partition: titles flagged Next up first, original order kept otherwise. */
export function floatNextUp(titles: Title[]): Title[] {
  return [...titles.filter((t) => t.nextUp), ...titles.filter((t) => !t.nextUp)];
}

export interface GenreCount {
  genre: string;
  count: number;
}

/** Each genre present in the given titles with how many titles have it, alphabetized. */
export function genreCounts(titles: Title[]): GenreCount[] {
  const counts = new Map<string, number>();
  for (const t of titles) for (const g of new Set(t.genres)) counts.set(g, (counts.get(g) ?? 0) + 1);
  return [...counts.entries()]
    .map(([genre, count]) => ({ genre, count }))
    .sort((a, b) => a.genre.localeCompare(b.genre, undefined, { sensitivity: "base" }));
}

/** The selected genre if it still exists in the list, else null ("All genres"). */
export function resolveGenre(selected: string | null, counts: GenreCount[]): string | null {
  return selected && counts.some((c) => c.genre === selected) ? selected : null;
}

/** Every genre present in the given titles, alphabetized. */
export function deriveGenres(titles: Title[]): string[] {
  return Array.from(new Set(titles.flatMap((t) => t.genres))).sort((a, b) =>
    a.localeCompare(b, "en"),
  );
}

export interface LibraryQuery {
  tab: LibraryTab;
  genre: string | null;
  query: string;
  sort: SortKey;
  /** Optional language / K-drama filter. */
  language?: LanguageKey | null;
}

export function applyLibraryQuery(titles: Title[], q: LibraryQuery): Title[] {
  const filtered = searchTitles(
    filterByLanguage(filterByGenre(filterByTab(titles, q.tab), q.genre), q.language ?? null),
    q.query,
  );
  const sorted = sortTitles(filtered, q.sort);
  return q.tab === "want" ? floatNextUp(sorted) : sorted;
}

/**
 * Short progress line for a TV card, e.g. "S2 of 5 · on E7".
 * Returns null for movies or shows without season data.
 */
export function seasonProgressLine(seasons: Season[]): string | null {
  if (seasons.length === 0) return null;
  const total = seasons.length;
  const seasonWord = total === 1 ? "season" : "seasons";
  if (seasons.every((s) => s.watched)) {
    return total === 1 ? "1 season · complete" : `All ${total} seasons complete`;
  }
  const started = seasons.some((s) => s.watched || s.episodesWatched > 0);
  if (!started) return `${total} ${seasonWord} · not started`;
  const current = seasons.find((s) => !s.watched) ?? seasons[seasons.length - 1];
  // Never point past the season's last episode (e.g. a season un-ticked after finishing it).
  const next =
    current.episodesTotal != null && current.episodesTotal > 0
      ? Math.min(current.episodesWatched + 1, current.episodesTotal)
      : current.episodesWatched + 1;
  return `S${current.seasonNumber} of ${total} · on E${next}`;
}

/** 0–100 progress for a season; 0 when the episode count is unknown. */
export function seasonPercent(season: Season): number {
  if (season.watched) return 100;
  if (!season.episodesTotal) return 0;
  return Math.min(100, Math.round((season.episodesWatched / season.episodesTotal) * 100));
}

export const VERDICT_LABELS: Record<Verdict, string> = {
  favorite: "Favorite",
  liked: "Liked",
  "didnt-like": "Didn't like",
};

export const STATUS_LABELS: Record<WatchStatus, string> = {
  watched: "Watched",
  watching: "Watching",
  "want-to-watch": "Want to watch",
};

export const TAB_LABELS: Record<LibraryTab, string> = {
  all: "All",
  movies: "Movies",
  tv: "TV Shows",
  want: "Want to Watch",
  favorites: "Favorites",
};

export const SORT_LABELS: Record<SortKey, string> = {
  recent: "Recently added",
  title: "Title A–Z",
  rating: "Highest rated",
  year: "Year",
};

/** Deterministic date formatting (same output on server and client). */
export function formatDate(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/**
 * Core domain types for Movies & Shows Tracker.
 *
 * These mirror the database schema planned for Milestone 3 (Supabase):
 * a `titles` table and a `seasons` table keyed by `title_id`.
 * Field names here are camelCase; the database will use snake_case.
 */

export type TitleKind = "movie" | "tv";

export type WatchStatus = "watched" | "watching" | "want-to-watch";

export type Verdict = "favorite" | "liked" | "didnt-like";

/**
 * Where a title's metadata came from.
 * - "tvmaze": TV metadata from api.tvmaze.com (externalId = TVMaze show id)
 * - "itunes": movie metadata from the iTunes Search API (Milestone 2)
 * - "manual": entered by hand / demo data with no external id yet
 */
export type ExternalSource = "tvmaze" | "itunes" | "manual";

export interface Title {
  id: string;
  externalSource: ExternalSource;
  externalId: string | null;
  title: string;
  kind: TitleKind;
  year: number;
  posterUrl: string | null;
  /** Human-readable credit for where the poster image came from. */
  posterSource: string | null;
  genres: string[];
  summary: string;
  status: WatchStatus;
  verdict: Verdict | null;
  /** 1–5 stars, or null when not rated. */
  rating: number | null;
  notes: string | null;
  /** ISO date (YYYY-MM-DD) the title was finished, or null. */
  dateWatched: string | null;
  /** Pinned to the top of the Want to Watch list. */
  nextUp: boolean;
  /** ISO timestamp the title was added to the library. */
  createdAt: string;
}

export interface Season {
  id: string;
  titleId: string;
  seasonNumber: number;
  /** null when the episode count has not been announced yet. */
  episodesTotal: number | null;
  episodesWatched: number;
  watched: boolean;
  verdict: Verdict | null;
  note: string | null;
}

export type LibraryTab = "all" | "movies" | "tv" | "want";

export type SortKey = "recent" | "title" | "rating" | "year";

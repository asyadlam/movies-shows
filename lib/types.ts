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
 * - "tmdb":   movie metadata from The Movie Database (externalId = TMDB movie id)
 * - "tvmaze": TV metadata from api.tvmaze.com (externalId = TVMaze show id)
 * - "manual": entered by hand / demo data with no external id
 */
export type ExternalSource = "tmdb" | "tvmaze" | "manual";

export interface Title {
  id: string;
  externalSource: ExternalSource;
  externalId: string | null;
  title: string;
  kind: TitleKind;
  /** Release / premiere year; null when unknown (never guessed). */
  year: number | null;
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
  /** Original-language title, when the source gave one (stored only once the language columns exist). */
  originalTitle?: string | null;
  /** Original language, ISO 639-1 code ("ko"). */
  originalLanguage?: string | null;
  /** Origin countries, ISO 3166-1 alpha-2 ("KR"). */
  originCountries?: string[];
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

export type LibraryTab = "all" | "movies" | "tv" | "want" | "favorites";

export type SortKey = "recent" | "title" | "rating" | "year";

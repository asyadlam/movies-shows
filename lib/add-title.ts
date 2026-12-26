/**
 * Pure helpers for the Add flow: turning a search result (or a blank manual
 * entry) plus the form's choices into a library Title and its Seasons.
 *
 * The result is saved to Supabase by lib/library-api.ts (Milestone 3); these
 * helpers do no I/O and touch no browser storage.
 */
import type { ExternalSource, Season, Title, TitleKind, Verdict, WatchStatus } from "./types";
import { KIND_BY_SOURCE, resultKey, type SearchResult } from "./search";
import { storableLanguage, type LanguageFields } from "./language";

export const PRESET_GENRES = [
  "Comedy",
  "Drama",
  "Romance",
  "Action",
  "Thriller",
  "Horror",
  "Sci-Fi",
  "Fantasy",
  "Documentary",
  "Animation",
] as const;

export const POSTER_SOURCE_LABELS: Record<ExternalSource, string | null> = {
  tmdb: "TMDB",
  tvmaze: "TVMaze API (static.tvmaze.com)",
  manual: null,
};

/** Everything the add form collects. */
export interface TitleDraft extends LanguageFields {
  externalSource: ExternalSource;
  externalId: string | null;
  title: string;
  kind: TitleKind;
  year: number | null;
  posterUrl: string | null;
  summary: string;
  genres: string[];
  status: WatchStatus;
  verdict: Verdict | null;
  rating: number | null;
  dateWatched: string | null;
  notes: string;
  nextUp: boolean;
}

export function draftFromResult(result: SearchResult): TitleDraft {
  return {
    externalSource: result.externalSource,
    externalId: result.externalId,
    title: result.title,
    kind: result.kind,
    year: result.year,
    posterUrl: result.posterUrl,
    summary: result.summary,
    genres: [...result.genres],
    ...storableLanguage(result),
    status: "want-to-watch",
    verdict: null,
    rating: null,
    dateWatched: null,
    notes: "",
    nextUp: false,
  };
}

export function blankManualDraft(): TitleDraft {
  return {
    externalSource: "manual",
    externalId: null,
    title: "",
    kind: "movie",
    year: null,
    posterUrl: null,
    summary: "",
    genres: [],
    status: "want-to-watch",
    verdict: null,
    rating: null,
    dateWatched: null,
    notes: "",
    nextUp: false,
  };
}

/** Keys ("source:id") of titles already in the library that came from an API. */
export function libraryKeys(titles: Pick<Title, "externalSource" | "externalId">[]): Set<string> {
  return new Set(
    titles
      .filter((t) => t.externalSource !== "manual" && t.externalId)
      .map((t) => resultKey(t)),
  );
}

export function isInLibrary(
  keys: Set<string>,
  item: { externalSource: string; externalId: string | null },
): boolean {
  return item.externalSource !== "manual" && item.externalId != null && keys.has(resultKey(item));
}

/** Parse a typed year; returns null for blank or implausible input. */
export function parseYear(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d{4}$/.test(trimmed)) return null;
  const year = Number(trimmed);
  return year >= 1870 && year <= 2200 ? year : null;
}

/** Season fields to save (a search `SeasonDraft` or an imported season both fit). */
export type SeasonInput = Omit<Season, "id" | "titleId">;

export interface BuildOptions {
  id: string;
  createdAt: string;
}

/** Build the library Title (+ Seasons) to add. Pure: id and time are passed in. */
export function buildLibraryEntry(
  draft: TitleDraft,
  seasonDrafts: readonly SeasonInput[],
  { id, createdAt }: BuildOptions,
): { title: Title; seasons: Season[] } {
  const notes = draft.notes.trim();
  // An API result's kind is fixed by its source (TMDB = movie, TVMaze = tv).
  const kind = draft.externalSource === "manual" ? draft.kind : KIND_BY_SOURCE[draft.externalSource];
  const title: Title = {
    id,
    externalSource: draft.externalSource,
    externalId: draft.externalId,
    title: draft.title.trim(),
    kind,
    year: draft.year,
    posterUrl: draft.posterUrl,
    posterSource: draft.posterUrl ? POSTER_SOURCE_LABELS[draft.externalSource] : null,
    genres: Array.from(new Set(draft.genres.map((g) => g.trim()).filter(Boolean))),
    summary: draft.summary.trim(),
    status: draft.status,
    verdict: draft.verdict,
    rating: draft.rating,
    notes: notes || null,
    dateWatched: draft.status === "want-to-watch" ? null : draft.dateWatched || null,
    nextUp: draft.status === "want-to-watch" ? draft.nextUp : false,
    createdAt,
    ...(draft.originalLanguage !== undefined || draft.originalTitle !== undefined || draft.originCountries !== undefined
      ? {
          originalTitle: draft.originalTitle ?? null,
          originalLanguage: draft.originalLanguage ?? null,
          originCountries: draft.originCountries ?? [],
        }
      : {}),
  };
  const seasons: Season[] =
    kind === "tv"
      ? seasonDrafts.map((s) => ({
          id: `${id}-s${s.seasonNumber}`,
          titleId: id,
          seasonNumber: s.seasonNumber,
          episodesTotal: s.episodesTotal,
          episodesWatched: s.episodesWatched,
          watched: s.watched,
          verdict: s.verdict,
          note: s.note,
        }))
      : [];
  return { title, seasons };
}

/**
 * Pure helpers for talking to Supabase: snake_case rows <-> the app's
 * camelCase `Title` / `Season` types, edit normalization, season arithmetic
 * and error classification. No I/O and no React, so all of it is unit tested.
 *
 * The database schema lives in supabase/schema.sql.
 */
import type {
  ExternalSource,
  Season,
  Title,
  TitleKind,
  Verdict,
  WatchStatus,
} from "./types";

// ---------------------------------------------------------------------------
// Row shapes (what PostgREST returns / accepts)
// ---------------------------------------------------------------------------

export interface TitleRow {
  id: string;
  user_id: string;
  external_source: ExternalSource;
  external_id: string | null;
  title: string;
  kind: TitleKind;
  year: number | null;
  poster_url: string | null;
  poster_source: string | null;
  genres: string[] | null;
  summary: string | null;
  status: WatchStatus;
  verdict: Verdict | null;
  rating: number | null;
  notes: string | null;
  date_watched: string | null;
  next_up: boolean;
  created_at: string;
  updated_at?: string;
  /** Language columns — exist only after docs/proposed-migration-language.sql has been run. */
  original_title?: string | null;
  original_language?: string | null;
  origin_countries?: string[] | null;
}

export interface SeasonRow {
  id: string;
  title_id: string;
  season_number: number;
  episodes_total: number | null;
  episodes_watched: number;
  watched: boolean;
  verdict: Verdict | null;
  note: string | null;
}

/** Columns the app sets on insert (id may be supplied; created_at/updated_at are DB defaults). */
export type TitleInsertRow = Omit<TitleRow, "id" | "created_at" | "updated_at"> & { id?: string };

/** Language columns for a write: present only when the title carries them (they are only set when storing is enabled). */
export function languageToRow(t: { originalTitle?: string | null; originalLanguage?: string | null; originCountries?: string[] }) {
  const row: { original_title?: string | null; original_language?: string | null; origin_countries?: string[] } = {};
  if (t.originalTitle !== undefined) row.original_title = t.originalTitle;
  if (t.originalLanguage !== undefined) row.original_language = t.originalLanguage;
  if (t.originCountries !== undefined) row.origin_countries = t.originCountries;
  return row;
}
export type SeasonInsertRow = Omit<SeasonRow, "id"> & { id?: string };

// ---------------------------------------------------------------------------
// Row -> app types
// ---------------------------------------------------------------------------

export function rowToTitle(row: TitleRow): Title {
  const language: Partial<Title> = {};
  if (row.original_title != null) language.originalTitle = row.original_title;
  if (row.original_language != null) language.originalLanguage = row.original_language;
  if (Array.isArray(row.origin_countries) && row.origin_countries.length > 0) language.originCountries = row.origin_countries;
  return {
    ...language,
    id: row.id,
    externalSource: row.external_source,
    externalId: row.external_id,
    title: row.title,
    kind: row.kind,
    year: row.year,
    posterUrl: row.poster_url,
    posterSource: row.poster_source,
    genres: Array.isArray(row.genres) ? row.genres : [],
    summary: row.summary ?? "",
    status: row.status,
    verdict: row.verdict,
    rating: row.rating,
    notes: row.notes,
    dateWatched: row.date_watched,
    nextUp: row.next_up,
    createdAt: row.created_at,
  };
}

export function rowToSeason(row: SeasonRow): Season {
  return {
    id: row.id,
    titleId: row.title_id,
    seasonNumber: row.season_number,
    episodesTotal: row.episodes_total,
    episodesWatched: row.episodes_watched,
    watched: row.watched,
    verdict: row.verdict,
    note: row.note,
  };
}

// ---------------------------------------------------------------------------
// App types -> rows
// ---------------------------------------------------------------------------

/** Title fields the app writes on insert. `summary` is stored as null when empty. */
export function titleToInsertRow(
  title: Omit<Title, "id" | "createdAt"> & { id?: string },
  userId: string,
): TitleInsertRow {
  const row: TitleInsertRow = {
    user_id: userId,
    external_source: title.externalSource,
    external_id: title.externalSource === "manual" ? null : title.externalId,
    title: title.title,
    kind: title.kind,
    year: title.year,
    poster_url: title.posterUrl,
    poster_source: title.posterSource,
    genres: title.genres,
    summary: title.summary.trim() === "" ? null : title.summary,
    status: title.status,
    verdict: title.verdict,
    rating: title.rating,
    notes: title.notes,
    date_watched: title.dateWatched,
    next_up: title.nextUp,
    ...languageToRow(title),
  };
  if (title.id) row.id = title.id;
  return row;
}

export function seasonToInsertRow(
  season: Omit<Season, "id" | "titleId">,
  titleId: string,
): SeasonInsertRow {
  return {
    title_id: titleId,
    season_number: season.seasonNumber,
    episodes_total: season.episodesTotal,
    episodes_watched: season.episodesWatched,
    watched: season.watched,
    verdict: season.verdict,
    note: season.note,
  };
}

// ---------------------------------------------------------------------------
// Editing a title
// ---------------------------------------------------------------------------

/** The fields the edit form can change. `notes` is plain text ("" = none). */
export interface TitleEdits {
  status: WatchStatus;
  verdict: Verdict | null;
  rating: number | null;
  genres: string[];
  dateWatched: string | null;
  notes: string;
  nextUp: boolean;
}

export function editsFromTitle(title: Title): TitleEdits {
  return {
    status: title.status,
    verdict: title.verdict,
    rating: title.rating,
    genres: [...title.genres],
    dateWatched: title.dateWatched,
    notes: title.notes ?? "",
    nextUp: title.nextUp,
  };
}

/**
 * Clean up edits the same way the add flow does: trimmed unique genres, empty
 * notes -> null, a Want-to-Watch title has no date watched, and only a
 * Want-to-Watch title can be Next up.
 */
export function normalizeEdits(edits: TitleEdits): Omit<TitleEdits, "notes"> & { notes: string | null } {
  const wantToWatch = edits.status === "want-to-watch";
  const notes = edits.notes.trim();
  return {
    status: edits.status,
    verdict: edits.verdict,
    rating: edits.rating,
    genres: Array.from(new Set(edits.genres.map((g) => g.trim()).filter(Boolean))),
    dateWatched: wantToWatch ? null : edits.dateWatched || null,
    notes: notes || null,
    nextUp: wantToWatch ? edits.nextUp : false,
  };
}

export type TitlePatch = ReturnType<typeof normalizeEdits>;

/** Apply normalized edits to a title (used for optimistic UI). */
export function applyTitlePatch(title: Title, patch: TitlePatch): Title {
  return { ...title, ...patch };
}

export function titlePatchToRow(patch: TitlePatch) {
  return {
    status: patch.status,
    verdict: patch.verdict,
    rating: patch.rating,
    genres: patch.genres,
    date_watched: patch.dateWatched,
    notes: patch.notes,
    next_up: patch.nextUp,
  };
}

// ---------------------------------------------------------------------------
// Matching a title to TMDB / TVMaze (metadata only; status, verdict, notes untouched)
// ---------------------------------------------------------------------------

export interface TitleMetadata {
  externalSource: ExternalSource;
  externalId: string | null;
  posterUrl: string | null;
  posterSource: string | null;
  year: number | null;
  genres: string[];
  summary: string;
  originalTitle?: string | null;
  originalLanguage?: string | null;
  originCountries?: string[];
}

export function metadataToRow(meta: TitleMetadata) {
  return {
    external_source: meta.externalSource,
    external_id: meta.externalSource === "manual" ? null : meta.externalId,
    poster_url: meta.posterUrl,
    poster_source: meta.posterSource,
    year: meta.year,
    genres: meta.genres,
    summary: meta.summary.trim() === "" ? null : meta.summary,
    ...languageToRow(meta),
  };
}

export function applyMetadata(title: Title, meta: TitleMetadata): Title {
  return { ...title, ...meta };
}

// ---------------------------------------------------------------------------
// Season changes
// ---------------------------------------------------------------------------

export interface SeasonPatch {
  /** Used by "Refresh from TVMaze" to update a changed episode count. */
  episodesTotal?: number | null;
  episodesWatched?: number;
  watched?: boolean;
  verdict?: Verdict | null;
  note?: string | null;
}

export function seasonPatchToRow(patch: SeasonPatch) {
  const row: Partial<
    Pick<SeasonRow, "episodes_total" | "episodes_watched" | "watched" | "verdict" | "note">
  > = {};
  if (patch.episodesTotal !== undefined) row.episodes_total = patch.episodesTotal;
  if (patch.episodesWatched !== undefined) row.episodes_watched = patch.episodesWatched;
  if (patch.watched !== undefined) row.watched = patch.watched;
  if (patch.verdict !== undefined) row.verdict = patch.verdict;
  if (patch.note !== undefined) row.note = patch.note;
  return row;
}

export function applySeasonPatch(season: Season, patch: SeasonPatch): Season {
  return { ...season, ...patch };
}

/** Clamp an episode count to 0..total (just >= 0 when the total isn't known). */
export function clampEpisodes(value: number, total: number | null): number {
  const whole = Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
  return total == null ? whole : Math.min(whole, total);
}

/**
 * Stepper: move episodes watched by `delta`, clamped to 0..total.
 * Reaching a known total marks the season watched; dropping below it clears
 * the flag. With an unknown total the watched flag is left alone.
 */
export function stepEpisodes(season: Season, delta: number): SeasonPatch {
  const next = clampEpisodes(season.episodesWatched + delta, season.episodesTotal);
  const patch: SeasonPatch = { episodesWatched: next };
  if (season.episodesTotal != null && season.episodesTotal > 0) {
    patch.watched = next >= season.episodesTotal;
  }
  return patch;
}

/**
 * Toggle "watched". Turning it on fills the progress bar when the total is
 * known; turning it off keeps the episode count so nothing is lost.
 */
export function toggleSeasonWatched(season: Season): SeasonPatch {
  if (season.watched) return { watched: false };
  const patch: SeasonPatch = { watched: true };
  if (season.episodesTotal != null) patch.episodesWatched = season.episodesTotal;
  return patch;
}

/**
 * "Mark season complete": progress fills to the known total and the season is
 * watched. With an unknown total only the flag is set (no episode count to invent).
 */
export function markSeasonComplete(season: Season): SeasonPatch {
  const patch: SeasonPatch = { watched: true };
  if (season.episodesTotal != null) patch.episodesWatched = season.episodesTotal;
  return patch;
}

/** "Mark season not started": zero episodes, not watched. Verdict and note are kept. */
export function markSeasonNotStarted(): SeasonPatch {
  return { episodesWatched: 0, watched: false };
}

/** The season number a manually added season should default to (highest + 1). */
export function nextSeasonNumber(seasons: Pick<Season, "seasonNumber">[]): number {
  return seasons.reduce((max, s) => Math.max(max, s.seasonNumber), 0) + 1;
}

// ---------------------------------------------------------------------------
// Quick status changes (Want to Watch flow)
// ---------------------------------------------------------------------------

/** Today as YYYY-MM-DD in the viewer's local time. Call from event handlers, not during render. */
export function localDateIso(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Edits for the one-tap "Start watching" / "Mark watched" buttons. Marking
 * watched keeps an existing date and otherwise defaults to `today`. Leaving
 * Want to Watch always clears Next up (normalizeEdits enforces it again on save).
 */
export function editsForStatus(title: Title, status: WatchStatus, today: string): TitleEdits {
  const edits = editsFromTitle(title);
  edits.status = status;
  if (status !== "want-to-watch") edits.nextUp = false;
  if (status === "watched") edits.dateWatched = title.dateWatched || today;
  return edits;
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

/** Anything with the fields PostgREST / GoTrue errors carry. */
export interface ErrorLike {
  code?: string | null;
  message?: string | null;
  status?: number | null;
  details?: string | null;
}

/** Postgres unique_violation, e.g. the (user, source, external id) index. */
export function isDuplicateError(error: ErrorLike | null | undefined): boolean {
  return error?.code === "23505";
}

/** An expired / invalid sign-in token (PostgREST PGRST301, or HTTP 401). */
export function isAuthExpiredError(error: ErrorLike | null | undefined): boolean {
  if (!error) return false;
  if (error.status === 401 || error.code === "PGRST301" || error.code === "PGRST303") return true;
  return /jwt (is )?expired|invalid jwt/i.test(error.message ?? "");
}

export type DbFailure =
  | { kind: "duplicate"; message: string }
  | { kind: "expired"; message: string }
  | { kind: "other"; message: string };

/** Turn a raw Supabase error into one of our failure kinds with a friendly message. */
export function classifyDbError(
  error: ErrorLike | null | undefined,
  fallback = "Something went wrong saving to your library. Please try again.",
): DbFailure {
  if (isDuplicateError(error)) {
    return { kind: "duplicate", message: "This title is already in your library." };
  }
  if (isAuthExpiredError(error)) {
    return { kind: "expired", message: "Your session expired. Please sign in again." };
  }
  return { kind: "other", message: fallback };
}

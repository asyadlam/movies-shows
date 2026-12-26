/**
 * JSON import: validate a file of title objects and plan what to insert.
 * Pure — no I/O. The documented format is in the README ("Importing a list").
 *
 * Accepted file: a JSON array of objects. Per entry:
 *   required  title (string), kind ("movie" | "tv"), status ("watched" | "watching" | "want-to-watch")
 *   optional  year, verdict, rating (1-5), genres[], notes, dateWatched (YYYY-MM-DD), nextUp,
 *             posterUrl (https, on an allowed poster host), externalSource ("tmdb" | "tvmaze" | "manual",
 *             default "manual"), externalId (required unless externalSource is "manual"),
 *             seasons[] (TV only): { seasonNumber, episodesTotal, episodesWatched, watched, verdict, note }
 * Unknown fields are ignored.
 */
import type { ExternalSource, Title, TitleKind, Verdict, WatchStatus } from "./types";
import { buildLibraryEntry, parseYear, type TitleDraft } from "./add-title";
import type { NewEntry } from "./library-api";
import { KIND_BY_SOURCE, resultKey } from "./search";
import { cleanCountries, cleanLanguageCode, storableLanguage } from "./language";

export const MAX_IMPORT_ENTRIES = 500;
export const MAX_IMPORT_BYTES = 2_000_000;

/** Hosts next/image is configured for in next.config.ts; other poster URLs are rejected. */
export const ALLOWED_POSTER_HOSTS = ["image.tmdb.org", "static.tvmaze.com", "upload.wikimedia.org"];

const KINDS: TitleKind[] = ["movie", "tv"];
const STATUSES: WatchStatus[] = ["watched", "watching", "want-to-watch"];
const VERDICTS: Verdict[] = ["favorite", "liked", "didnt-like"];
const SOURCES: ExternalSource[] = ["tmdb", "tvmaze", "manual"];

export interface ImportSeason {
  seasonNumber: number;
  episodesTotal: number | null;
  episodesWatched: number;
  watched: boolean;
  verdict: Verdict | null;
  note: string | null;
}

export interface ImportEntry {
  title: string;
  kind: TitleKind;
  year: number | null;
  status: WatchStatus;
  verdict: Verdict | null;
  rating: number | null;
  genres: string[];
  notes: string | null;
  dateWatched: string | null;
  nextUp: boolean;
  posterUrl: string | null;
  externalSource: ExternalSource;
  externalId: string | null;
  seasons: ImportSeason[];
  /** Not part of the import file format: filled in only by poster/detail matching. */
  summary?: string;
  /** Optional in the file (and in exports once the language columns exist): original title / language / countries. */
  originalTitle?: string | null;
  originalLanguage?: string | null;
  originCountries?: string[];
}

export type EntryValidation = { ok: true; entry: ImportEntry } | { ok: false; reason: string };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const missing = (v: unknown) => v === undefined || v === null;

function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : null;
}

function wholeNumber(value: unknown, min: number, max: number): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max ? value : null;
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function allowedPosterUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && ALLOWED_POSTER_HOSTS.includes(url.hostname);
  } catch {
    return false;
  }
}

function validateSeason(raw: unknown): { ok: true; season: ImportSeason } | { ok: false; reason: string } {
  if (!isObj(raw)) return { ok: false, reason: "a season is not an object" };
  const seasonNumber = wholeNumber(raw.seasonNumber, 1, 999);
  if (seasonNumber === null) return { ok: false, reason: "season needs a whole seasonNumber (1 or more)" };
  const episodesTotal = missing(raw.episodesTotal) ? null : wholeNumber(raw.episodesTotal, 0, 10000);
  if (!missing(raw.episodesTotal) && episodesTotal === null) {
    return { ok: false, reason: `season ${seasonNumber}: episodesTotal must be a whole number or null` };
  }
  const episodesWatched = missing(raw.episodesWatched) ? 0 : wholeNumber(raw.episodesWatched, 0, 10000);
  if (episodesWatched === null) {
    return { ok: false, reason: `season ${seasonNumber}: episodesWatched must be a whole number` };
  }
  if (episodesTotal !== null && episodesWatched > episodesTotal) {
    return { ok: false, reason: `season ${seasonNumber}: episodesWatched is more than episodesTotal` };
  }
  if (!missing(raw.watched) && typeof raw.watched !== "boolean") {
    return { ok: false, reason: `season ${seasonNumber}: watched must be true or false` };
  }
  const verdict = missing(raw.verdict) ? null : oneOf(raw.verdict, VERDICTS);
  if (!missing(raw.verdict) && verdict === null) {
    return { ok: false, reason: `season ${seasonNumber}: unknown verdict` };
  }
  if (!missing(raw.note) && typeof raw.note !== "string") {
    return { ok: false, reason: `season ${seasonNumber}: note must be text` };
  }
  const note = typeof raw.note === "string" && raw.note.trim() ? raw.note.trim() : null;
  return {
    ok: true,
    season: {
      seasonNumber,
      episodesTotal,
      episodesWatched,
      watched: raw.watched === true,
      verdict,
      note,
    },
  };
}

/** Validate one raw entry. Returns a normalized entry or the reason it was rejected. */
export function validateImportEntry(raw: unknown): EntryValidation {
  if (!isObj(raw)) return { ok: false, reason: "not an object" };

  const title = typeof raw.title === "string" ? raw.title.trim() : "";
  if (!title) return { ok: false, reason: "missing title" };
  if (title.length > 300) return { ok: false, reason: "title is too long" };

  const kind = oneOf(raw.kind, KINDS);
  if (!kind) return { ok: false, reason: 'kind must be "movie" or "tv"' };

  const status = oneOf(raw.status, STATUSES);
  if (!status) return { ok: false, reason: 'status must be "watched", "watching" or "want-to-watch"' };

  let year: number | null = null;
  if (!missing(raw.year)) {
    year = typeof raw.year === "number" ? wholeNumber(raw.year, 1870, 2200) : parseYear(String(raw.year));
    if (year === null) return { ok: false, reason: "year must be a 4-digit year" };
  }

  const verdict = missing(raw.verdict) ? null : oneOf(raw.verdict, VERDICTS);
  if (!missing(raw.verdict) && verdict === null) return { ok: false, reason: "unknown verdict" };

  const rating = missing(raw.rating) ? null : wholeNumber(raw.rating, 1, 5);
  if (!missing(raw.rating) && rating === null) return { ok: false, reason: "rating must be 1 to 5" };

  let genres: string[] = [];
  if (!missing(raw.genres)) {
    if (!Array.isArray(raw.genres) || raw.genres.some((g) => typeof g !== "string")) {
      return { ok: false, reason: "genres must be a list of text" };
    }
    genres = Array.from(new Set((raw.genres as string[]).map((g) => g.trim()).filter(Boolean)));
  }

  if (!missing(raw.notes) && typeof raw.notes !== "string") return { ok: false, reason: "notes must be text" };
  const notes = typeof raw.notes === "string" && raw.notes.trim() ? raw.notes.trim() : null;

  let dateWatched: string | null = null;
  if (!missing(raw.dateWatched) && raw.dateWatched !== "") {
    if (typeof raw.dateWatched !== "string" || !validDate(raw.dateWatched)) {
      return { ok: false, reason: "dateWatched must be YYYY-MM-DD" };
    }
    dateWatched = raw.dateWatched;
  }

  if (!missing(raw.nextUp) && typeof raw.nextUp !== "boolean") {
    return { ok: false, reason: "nextUp must be true or false" };
  }

  let posterUrl: string | null = null;
  if (!missing(raw.posterUrl) && raw.posterUrl !== "") {
    if (typeof raw.posterUrl !== "string" || !allowedPosterUrl(raw.posterUrl)) {
      return {
        ok: false,
        reason: `posterUrl must be an https URL on ${ALLOWED_POSTER_HOSTS.join(", ")}`,
      };
    }
    posterUrl = raw.posterUrl;
  }

  const externalSource = missing(raw.externalSource) ? "manual" : oneOf(raw.externalSource, SOURCES);
  if (!externalSource) return { ok: false, reason: 'externalSource must be "tmdb", "tvmaze" or "manual"' };
  if (externalSource !== "manual" && KIND_BY_SOURCE[externalSource] !== kind) {
    return { ok: false, reason: `${externalSource} titles are ${KIND_BY_SOURCE[externalSource]}s, not ${kind}s` };
  }

  let externalId: string | null = null;
  if (externalSource !== "manual") {
    const idValue = typeof raw.externalId === "number" ? String(raw.externalId) : raw.externalId;
    if (typeof idValue !== "string" || !idValue.trim() || idValue.trim().length > 64) {
      return { ok: false, reason: `externalId is required when externalSource is "${externalSource}"` };
    }
    externalId = idValue.trim();
  }

  // Optional language fields (written by exports once the language columns exist). Bad values are dropped, not fatal.
  const originalTitle = typeof raw.originalTitle === "string" && raw.originalTitle.trim() ? raw.originalTitle.trim().slice(0, 300) : null;
  const originalLanguage = typeof raw.originalLanguage === "string" ? cleanLanguageCode(raw.originalLanguage) : null;
  const originCountries = Array.isArray(raw.originCountries) ? cleanCountries(raw.originCountries as string[]) : [];

  const seasons: ImportSeason[] = [];
  if (!missing(raw.seasons)) {
    if (!Array.isArray(raw.seasons)) return { ok: false, reason: "seasons must be a list" };
    if (kind === "tv") {
      const seen = new Set<number>();
      for (const rawSeason of raw.seasons) {
        const result = validateSeason(rawSeason);
        if (!result.ok) return { ok: false, reason: result.reason };
        if (seen.has(result.season.seasonNumber)) {
          return { ok: false, reason: `season ${result.season.seasonNumber} appears twice` };
        }
        seen.add(result.season.seasonNumber);
        seasons.push(result.season);
      }
      seasons.sort((a, b) => a.seasonNumber - b.seasonNumber);
    } // movies: any seasons list is ignored
  }

  return {
    ok: true,
    entry: {
      title,
      kind,
      year,
      status,
      verdict,
      rating,
      genres,
      notes,
      dateWatched,
      nextUp: raw.nextUp === true,
      posterUrl,
      externalSource,
      externalId,
      seasons,
      ...(originalTitle || originalLanguage || originCountries.length > 0
        ? { originalTitle, originalLanguage, originCountries }
        : {}),
    },
  };
}

/** Parse the file's text: must be a JSON array, within the size and count limits. */
export function parseImportText(
  text: string,
): { ok: true; items: unknown[] } | { ok: false; error: string } {
  if (text.length > MAX_IMPORT_BYTES) {
    return { ok: false, error: "That file is too large (limit 2 MB)." };
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: "That file isn't valid JSON." };
  }
  if (!Array.isArray(data)) {
    return { ok: false, error: "The file should contain a JSON array of titles, like [ { … }, { … } ]." };
  }
  if (data.length === 0) return { ok: false, error: "The file has no titles in it." };
  if (data.length > MAX_IMPORT_ENTRIES) {
    return { ok: false, error: `Too many titles in one file (limit ${MAX_IMPORT_ENTRIES}).` };
  }
  return { ok: true, items: data };
}

type KeyedTitle = Pick<Title, "externalSource" | "externalId" | "title" | "year" | "kind">;

/** Case-insensitive "same manual title": exact title text (trimmed) + year + kind. */
export function manualKey(t: Pick<Title, "title" | "year" | "kind">): string {
  return `manual|${t.title.trim().toLowerCase()}|${t.year ?? ""}|${t.kind}`;
}

export interface ImportPlan {
  /** Valid, non-duplicate entries, in file order. */
  entries: ImportEntry[];
  /** Rejected entries, with their 1-based position in the file. */
  invalid: { position: number; reason: string }[];
  /** Entries skipped because the library (or an earlier entry in the file) already has them. */
  duplicates: number;
}

/**
 * Decide what to insert. Duplicates are skipped by (externalSource, externalId)
 * for API titles, and by exact title + year + kind for manual ones — against the
 * existing library and against earlier entries in the same file.
 */
export function planImport(items: unknown[], existing: KeyedTitle[]): ImportPlan {
  const apiKeys = new Set<string>();
  const manualKeys = new Set<string>();
  for (const t of existing) {
    if (t.externalSource !== "manual" && t.externalId) apiKeys.add(resultKey(t));
    manualKeys.add(manualKey(t));
  }

  const plan: ImportPlan = { entries: [], invalid: [], duplicates: 0 };
  items.forEach((raw, i) => {
    const result = validateImportEntry(raw);
    if (!result.ok) {
      plan.invalid.push({ position: i + 1, reason: result.reason });
      return;
    }
    const { entry } = result;
    const isApi = entry.externalSource !== "manual";
    const duplicate = isApi
      ? apiKeys.has(resultKey(entry))
      : manualKeys.has(manualKey(entry));
    if (duplicate) {
      plan.duplicates += 1;
      return;
    }
    if (isApi) apiKeys.add(resultKey(entry));
    manualKeys.add(manualKey(entry));
    plan.entries.push(entry);
  });
  return plan;
}

/** Turn a validated entry into the title + seasons to insert (same rules as the add form). */
export function importEntryToNew(entry: ImportEntry): NewEntry {
  const draft: TitleDraft = {
    externalSource: entry.externalSource,
    externalId: entry.externalId,
    title: entry.title,
    kind: entry.kind,
    year: entry.year,
    posterUrl: entry.posterUrl,
    summary: entry.summary ?? "",
    genres: entry.genres,
    status: entry.status,
    verdict: entry.verdict,
    rating: entry.rating,
    dateWatched: entry.dateWatched,
    notes: entry.notes ?? "",
    nextUp: entry.nextUp,
    ...storableLanguage(entry),
  };
  const built = buildLibraryEntry(draft, entry.seasons, { id: "import", createdAt: "" });
  const { id: _id, createdAt: _createdAt, ...title } = built.title;
  void _id;
  void _createdAt;
  return {
    title,
    seasons: built.seasons.map(({ seasonNumber, episodesTotal, episodesWatched, watched, verdict, note }) => ({
      seasonNumber,
      episodesTotal,
      episodesWatched,
      watched,
      verdict,
      note,
    })),
  };
}

export interface ImportSummary {
  imported: number;
  /** invalid + duplicate entries. */
  skipped: number;
  invalid: number;
  duplicates: number;
  /** Entries that were valid but couldn't be saved (network / database error). */
  failed: number;
}

export function summaryText(s: ImportSummary): string {
  const parts: string[] = [];
  if (s.invalid) parts.push(`${s.invalid} invalid`);
  if (s.duplicates) parts.push(`${s.duplicates} already in your library`);
  const detail = parts.length ? ` (${parts.join(", ")})` : "";
  const failed = s.failed ? ` ${s.failed} couldn't be saved — try importing again.` : "";
  return `Imported ${s.imported}, skipped ${s.skipped}${detail}.${failed}`;
}

/**
 * Match imported (or existing manual) titles against TMDB / TVMaze so they get
 * posters, years, genres, summaries and — for TV — seasons.
 *
 * All searching goes through this site's own /api/search and /api/shows/<id>/seasons
 * routes (so the TMDB token never reaches the browser, and the server cache and
 * per-source outcomes apply). The pure parts (the matching rule, applying a match,
 * building the final import list) have no I/O; `resolveEntries` takes its fetchers as
 * arguments so it can be tested with fakes.
 */
import type { ImportEntry, ImportSeason } from "./import";
import {
  KIND_BY_SOURCE,
  MAX_QUERY_LENGTH,
  MIN_QUERY_LENGTH,
  resultKey,
  type SearchResult,
  type SearchSource,
  type SearchSuccessBody,
  type SeasonDraft,
  type SourceStatus,
} from "./search";
import { storableLanguage, titleKey } from "./language";
import type { Title, TitleKind, WatchStatus } from "./types";

export const MAX_CANDIDATES = 4;
export const MATCH_DELAY_MS = 250;

// ---------------------------------------------------------------------------
// The matching rule
// ---------------------------------------------------------------------------

export type MatchDecision =
  | { type: "auto"; result: SearchResult }
  | { type: "review"; candidates: SearchResult[] }
  | { type: "none" };

type Matchable = Pick<ImportEntry, "title" | "kind" | "year" | "externalSource" | "externalId">;

/** Same title ignoring case, accents and punctuation ("Saint-Tropez" = "Saint Tropez"); Hangul etc. compared as-is. */
export function isExactTitle(a: string, b: string): boolean {
  return titleKey(a) === titleKey(b);
}

/** The entry's title matches the result's display title or its original-language title. */
export function matchesResultTitle(entryTitle: string, result: Pick<SearchResult, "title" | "originalTitle">): boolean {
  return isExactTitle(entryTitle, result.title) || (!!result.originalTitle && isExactTitle(entryTitle, result.originalTitle));
}

/**
 * Conservative: auto-accept only when the TOP result has exactly the entry's title
 * (case / accent-insensitive), the same kind, and — if the entry has a year — the same year.
 * Anything else with results is "review" (top few candidates, in search order).
 */
export function classifyMatch(entry: Matchable, results: SearchResult[]): MatchDecision {
  if (results.length === 0) return { type: "none" };
  const [top] = results;
  const yearOk = entry.year == null || top.year === entry.year;
  if (matchesResultTitle(entry.title, top) && top.kind === entry.kind && yearOk) {
    return { type: "auto", result: top };
  }
  return { type: "review", candidates: results.slice(0, MAX_CANDIDATES) };
}

/** Entries worth searching for: manual ones, and any entry still lacking a poster. */
export function needsMatching(entry: Pick<ImportEntry, "externalSource" | "posterUrl">): boolean {
  return entry.externalSource === "manual" || !entry.posterUrl;
}

/** The query to send for a title, or null when it can't be searched (too short / too long). */
export function searchQueryFor(title: string): string | null {
  const q = title.replace(/\s+/g, " ").trim();
  return q.length >= MIN_QUERY_LENGTH && q.length <= MAX_QUERY_LENGTH ? q : null;
}

/** A note when the source that covers this kind couldn't be searched, else null. */
export function sourceProblem(
  kind: TitleKind,
  sources: Record<SearchSource, SourceStatus> | undefined,
): string | null {
  if (!sources) return null;
  const source = (Object.keys(KIND_BY_SOURCE) as SearchSource[]).find((s) => KIND_BY_SOURCE[s] === kind);
  const status = source ? sources[source] : undefined;
  if (!status || status.status === "ok") return null;
  return status.message;
}

// ---------------------------------------------------------------------------
// Applying a match
// ---------------------------------------------------------------------------

/**
 * Seasons for a newly matched TV show. A watched show gets every season marked
 * watched (episodes = total where known); watching / want-to-watch start at 0
 * (set exact progress afterwards with "I'm at…").
 */
export function seasonsForMatch(status: WatchStatus, drafts: SeasonDraft[]): ImportSeason[] {
  return drafts.map((d) => {
    const done = status === "watched";
    return {
      seasonNumber: d.seasonNumber,
      episodesTotal: d.episodesTotal,
      episodesWatched: done && d.episodesTotal != null ? d.episodesTotal : 0,
      watched: done,
      verdict: null,
      note: null,
    };
  });
}

/**
 * Fill an entry from a search result. Everything the file said (status, verdict, rating, notes,
 * dateWatched, nextUp, title) is kept, as are its genres if it listed any and its own seasons if
 * it had them. Poster, source/id, summary and (when missing) year, genres and seasons come from the match.
 */
export function applyMatch(entry: ImportEntry, result: SearchResult, seasons: ImportSeason[]): ImportEntry {
  return {
    ...entry,
    kind: result.kind,
    externalSource: result.externalSource,
    externalId: result.externalId,
    posterUrl: result.posterUrl ?? entry.posterUrl,
    year: result.year ?? entry.year,
    genres: entry.genres.length > 0 ? entry.genres : [...result.genres],
    summary: result.summary,
    ...storableLanguage(result),
    seasons: result.kind === "tv" ? (entry.seasons.length > 0 ? entry.seasons : seasons) : [],
  };
}

// ---------------------------------------------------------------------------
// Resolving a list of entries (sequential, polite, cancellable)
// ---------------------------------------------------------------------------

export type SearchOutcome = { ok: true; body: SearchSuccessBody } | { ok: false; error: string };

export interface EnrichDeps {
  search: (query: string, signal?: AbortSignal) => Promise<SearchOutcome>;
  /** TVMaze season list for a show id, or null when it couldn't be loaded. */
  seasons: (tvmazeId: string, signal?: AbortSignal) => Promise<SeasonDraft[] | null>;
  sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
}

export type Resolution =
  /** Not searched: already has a poster and an id. */
  | { status: "unchanged" }
  | { status: "matched"; result: SearchResult; seasons: ImportSeason[]; note?: string }
  | { status: "review"; candidates: SearchResult[] }
  /** Stays as it is (no match, source down, …) with the reason. */
  | { status: "manual"; note: string };

export type ResolveOutcome = { cancelled: false; resolutions: Resolution[] } | { cancelled: true };

async function resolveOne(entry: ImportEntry, deps: EnrichDeps, signal?: AbortSignal): Promise<Resolution> {
  if (!needsMatching(entry)) return { status: "unchanged" };
  const query = searchQueryFor(entry.title);
  if (!query) return { status: "manual", note: "Title is too short or too long to search for." };

  const outcome = await deps.search(query, signal);
  if (!outcome.ok) return { status: "manual", note: outcome.error };
  const { results, sources } = outcome.body;

  // An API entry that only lacks a poster: accept only the very same title id.
  if (entry.externalSource !== "manual" && entry.externalId) {
    const same = results.find((r) => resultKey(r) === resultKey(entry));
    return same
      ? { status: "matched", result: same, seasons: [] }
      : { status: "manual", note: "Couldn't find this title again to fetch its poster." };
  }

  const decision = classifyMatch(entry, results);
  if (decision.type === "none") {
    return { status: "manual", note: sourceProblem(entry.kind, sources) ?? "No match found." };
  }
  if (decision.type === "review") return { status: "review", candidates: decision.candidates };

  const { result } = decision;
  if (result.kind !== "tv" || entry.seasons.length > 0) return { status: "matched", result, seasons: [] };
  const drafts = await deps.seasons(result.externalId, signal);
  return drafts
    ? { status: "matched", result, seasons: seasonsForMatch(entry.status, drafts) }
    : {
        status: "matched",
        result,
        seasons: [],
        note: "Seasons couldn't be loaded; use “Refresh seasons from TVMaze” on this show later.",
      };
}

/**
 * Resolve every entry one after another (with a short pause between searches). A failed search
 * leaves just that entry manual; it never fails the run. Abort `signal` to cancel: nothing is written here.
 */
export async function resolveEntries(
  entries: ImportEntry[],
  deps: EnrichDeps,
  opts: { signal?: AbortSignal; delayMs?: number; onProgress?: (done: number, total: number) => void } = {},
): Promise<ResolveOutcome> {
  const { signal, delayMs = MATCH_DELAY_MS, onProgress } = opts;
  const resolutions: Resolution[] = [];
  for (let i = 0; i < entries.length; i++) {
    if (signal?.aborted) return { cancelled: true };
    const entry = entries[i];
    let resolution: Resolution;
    try {
      resolution = await resolveOne(entry, deps, signal);
    } catch {
      if (signal?.aborted) return { cancelled: true };
      resolution = { status: "manual", note: "Search failed for this title." };
    }
    if (signal?.aborted) return { cancelled: true };
    resolutions.push(resolution);
    onProgress?.(i + 1, entries.length);
    if (resolution.status !== "unchanged" && i < entries.length - 1 && delayMs > 0) {
      await deps.sleep(delayMs, signal);
    }
  }
  return { cancelled: false, resolutions };
}

// ---------------------------------------------------------------------------
// Building the final import list
// ---------------------------------------------------------------------------

/** What the user chose for an entry that needed review: a candidate, or null = keep manual. */
export type ReviewPicks = Record<number, SearchResult | null>;

export interface PreparedEntry {
  entry: ImportEntry;
  matched: boolean;
  /** Why this entry stayed manual / what to know about it. */
  note?: string;
}

export interface FinalPlan {
  entries: PreparedEntry[];
  /** Entries dropped because the matched title is already in the library (or earlier in the file). */
  duplicates: { title: string; key: string }[];
  matched: number;
  /** Matched entries that came back with no poster. */
  matchedWithoutPoster: number;
  keptManual: number;
}

/**
 * Turn resolutions (plus the user's review picks and the seasons fetched for those picks)
 * into what gets written. A matched title whose source+id is already in the library, or
 * earlier in this file, is skipped as a duplicate.
 */
export function buildFinalPlan(
  entries: ImportEntry[],
  resolutions: Resolution[],
  picks: ReviewPicks,
  pickSeasons: Record<number, ImportSeason[]>,
  existingKeys: Set<string>,
): FinalPlan {
  const plan: FinalPlan = { entries: [], duplicates: [], matched: 0, matchedWithoutPoster: 0, keptManual: 0 };
  const seen = new Set(existingKeys);

  entries.forEach((entry, i) => {
    const res = resolutions[i] ?? { status: "unchanged" as const };
    let prepared: PreparedEntry;
    if (res.status === "matched") {
      prepared = { entry: applyMatch(entry, res.result, res.seasons), matched: true, note: res.note };
    } else if (res.status === "review") {
      const pick = picks[i] ?? null;
      prepared = pick
        ? { entry: applyMatch(entry, pick, pickSeasons[i] ?? []), matched: true }
        : { entry, matched: false, note: "You kept this one manual." };
    } else if (res.status === "manual") {
      prepared = { entry, matched: false, note: res.note };
    } else {
      prepared = { entry, matched: false };
    }

    const e = prepared.entry;
    if (e.externalSource !== "manual" && e.externalId) {
      const key = resultKey(e);
      if (seen.has(key)) {
        plan.duplicates.push({ title: e.title, key });
        return;
      }
      seen.add(key);
    }
    if (prepared.matched) {
      plan.matched += 1;
      if (!e.posterUrl) plan.matchedWithoutPoster += 1;
    } else if (e.externalSource === "manual") {
      plan.keptManual += 1;
    }
    plan.entries.push(prepared);
  });
  return plan;
}

/** Candidates for one title that is already in the library: same kind only, so a kind never flips. */
export function candidatesForTitle(
  title: Pick<Title, "title" | "kind" | "year">,
  results: SearchResult[],
): { candidates: SearchResult[]; autoIndex: number | null } {
  const sameKind = results.filter((r) => r.kind === title.kind);
  const decision = classifyMatch(
    { title: title.title, kind: title.kind, year: title.year, externalSource: "manual", externalId: null },
    sameKind,
  );
  if (decision.type === "none") return { candidates: [], autoIndex: null };
  if (decision.type === "auto") return { candidates: sameKind.slice(0, MAX_CANDIDATES), autoIndex: 0 };
  return { candidates: decision.candidates, autoIndex: null };
}

export interface ImportSummaryCounts {
  imported: number;
  matched: number;
  matchedWithoutPoster: number;
  keptManual: number;
  duplicates: number;
  invalid: number;
  failed: number;
}

/** "Imported N (M matched with posters, K kept manual, S skipped as duplicates, I invalid)." */
export function enrichedSummaryText(s: ImportSummaryCounts): string {
  const posterNote =
    s.matchedWithoutPoster > 0 ? ` (${s.matchedWithoutPoster} of them have no poster available)` : "";
  const head =
    `Imported ${s.imported} (${s.matched} matched with posters${posterNote}, ${s.keptManual} kept manual, ` +
    `${s.duplicates} skipped as duplicates, ${s.invalid} invalid).`;
  return s.failed ? `${head} ${s.failed} couldn't be saved — try importing again.` : head;
}

/**
 * Title search normalization — pure logic, no network.
 *
 * Two upstream APIs with different response shapes are mapped into one
 * `SearchResult` type, deduped, ranked and capped here:
 *   - Movies: TMDB    (https://api.themoviedb.org/3/search/movie)
 *   - TV:     TVMaze  (https://api.tvmaze.com/search/shows)
 *
 * Movies came from the iTunes Search API until December 2026, when Apple's
 * movie index started returning resultCount 0 for every search. Only the
 * movie adapter changed; the merge / dedupe / ranking below did not.
 *
 * The network calls live in lib/upstream.ts; everything in this file is
 * unit-tested against recorded fixtures in tests/.
 */
import { cleanCountries, cleanLanguageCode, languageFromTvmaze, titleKey } from "./language";
import type { TitleKind } from "./types";

export type SearchSource = "tmdb" | "tvmaze";

export interface SearchResult {
  externalSource: SearchSource;
  externalId: string;
  title: string;
  kind: TitleKind;
  /** null when the upstream gives no usable date — never guessed. */
  year: number | null;
  posterUrl: string | null;
  genres: string[];
  summary: string;
  /**
   * How well-known this title is, on a 0–100 scale comparable across sources
   * (see `tmdbProminence` / `tvmazeProminence`). Only used to order results
   * whose titles match the query exactly; `null` when the source gave no signal.
   */
  prominence?: number | null;
  /** Title in the original language, only when it differs from `title`. */
  originalTitle?: string | null;
  /** ISO 639-1 code of the original language ("ko"), when the source says. */
  originalLanguage?: string | null;
  /** ISO 3166-1 alpha-2 origin countries ("KR"), when the source says (TMDB movie search does not). */
  originCountries?: string[];
}

export const MAX_RESULTS = 12;
export const MIN_QUERY_LENGTH = 2;
export const MAX_QUERY_LENGTH = 100;

export const SOURCE_LABELS: Record<SearchSource, string> = {
  tmdb: "TMDB",
  tvmaze: "TVMaze",
};

/** Movie source first: the order sources are interleaved and reported in. */
export const SEARCH_SOURCES: SearchSource[] = ["tmdb", "tvmaze"];

/**
 * A result's kind always comes from its source, never from its title, type or
 * year: everything from TMDB's movie search is a movie, and everything from
 * TVMaze is TV — including TV movies and film adaptations listed there.
 * Example: "Dirty Dancing" is a 1987 movie (TMDB) and a 1988 TV series
 * (TVMaze); both must be returned, each with its own kind.
 */
export const KIND_BY_SOURCE: Record<SearchSource, TitleKind> = {
  tmdb: "movie",
  tvmaze: "tv",
};

/** Force a result's kind to match its source (defensive; mappers already do). */
export function withSourceKind(r: SearchResult): SearchResult {
  const kind = KIND_BY_SOURCE[r.externalSource];
  return r.kind === kind ? r : { ...r, kind };
}

// ---------------------------------------------------------------------------
// Upstream response shapes (only the fields we read; everything optional,
// because upstream data is untrusted)
// ---------------------------------------------------------------------------

/** One movie in TMDB's /3/search/movie response. */
export interface TmdbMovie {
  id?: number;
  title?: string | null;
  original_title?: string | null;
  original_language?: string | null;
  release_date?: string | null;
  overview?: string | null;
  poster_path?: string | null;
  genre_ids?: number[] | null;
  adult?: boolean;
  /** TMDB's rolling popularity score: unbounded, ~1–5 obscure, ~15–60 well known. */
  popularity?: number | null;
}

export interface TmdbSearchResponse {
  page?: number;
  results?: TmdbMovie[];
  total_pages?: number;
  total_results?: number;
}

export interface TmdbGenreListResponse {
  genres?: { id?: number; name?: string }[];
}

export interface TVMazeShow {
  id?: number;
  name?: string | null;
  premiered?: string | null;
  genres?: string[] | null;
  summary?: string | null;
  image?: { medium?: string | null; original?: string | null } | null;
  /** TVMaze's own 0–100 prominence rating (~100 for the biggest shows, <40 for obscure ones). */
  weight?: number | null;
  /** Language name, e.g. "Korean". */
  language?: string | null;
  network?: { country?: { code?: string | null } | null } | null;
  webChannel?: { country?: { code?: string | null } | null } | null;
}

export interface TVMazeSearchHit {
  score?: number;
  show?: TVMazeShow;
}

export interface TVMazeSeason {
  id?: number;
  number?: number | null;
  episodeOrder?: number | null;
}

export interface TVMazeEpisode {
  id?: number;
  season?: number | null;
  number?: number | null;
  type?: string | null;
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

/** Lowercase, strip accents and surrounding whitespace for comparisons. */
export function normalizeForMatch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Four-digit year at the start of an ISO-ish date, else null. */
export function yearFromDate(date: string | null | undefined): number | null {
  if (!date) return null;
  const match = /^(\d{4})/.exec(date.trim());
  if (!match) return null;
  const year = Number(match[1]);
  return year >= 1870 && year <= 2200 ? year : null;
}

export const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p/w500";

/** Full w500 poster URL for a TMDB poster_path, or null. */
export function tmdbPosterUrl(posterPath: string | null | undefined): string | null {
  if (!posterPath || typeof posterPath !== "string") return null;
  const path = posterPath.trim();
  if (!/^\/[\w.-]+$/.test(path)) return null;
  return `${TMDB_IMAGE_BASE}${path}`;
}

/**
 * TMDB movie genre ids -> names (TMDB's /3/genre/movie/list, en-US). Used as
 * a fallback so a failed genre-list request never breaks search.
 */
export const TMDB_GENRE_FALLBACK: Record<number, string> = {
  28: "Action",
  12: "Adventure",
  16: "Animation",
  35: "Comedy",
  80: "Crime",
  99: "Documentary",
  18: "Drama",
  10751: "Family",
  14: "Fantasy",
  36: "History",
  27: "Horror",
  10402: "Music",
  9648: "Mystery",
  10749: "Romance",
  878: "Science Fiction",
  10770: "TV Movie",
  53: "Thriller",
  10752: "War",
  37: "Western",
};

/** TMDB genre names that differ from our preset chips. Others pass through. */
export const TMDB_GENRE_TO_PRESET: Record<string, string> = {
  "Science Fiction": "Sci-Fi",
};

/** TVMaze genre names that differ from our preset chips. Others pass through unchanged. */
export const TVMAZE_GENRE_TO_PRESET: Record<string, string> = {
  "Science-Fiction": "Sci-Fi",
};

export type GenreNames = Map<number, string>;

/** Build an id -> name map: live TMDB list on top of the static fallback. */
export function buildGenreNames(body: unknown): GenreNames {
  const names: GenreNames = new Map(
    Object.entries(TMDB_GENRE_FALLBACK).map(([id, name]) => [Number(id), name]),
  );
  const genres = (body as TmdbGenreListResponse | null)?.genres;
  if (Array.isArray(genres)) {
    for (const g of genres) {
      if (typeof g?.id === "number" && typeof g.name === "string" && g.name.trim()) {
        names.set(g.id, g.name.trim());
      }
    }
  }
  return names;
}

/** Resolve genre ids to names, mapped onto our presets; unknown ids are dropped. */
export function resolveTmdbGenres(ids: number[] | null | undefined, names: GenreNames): string[] {
  if (!Array.isArray(ids)) return [];
  const out: string[] = [];
  for (const id of ids) {
    const name = names.get(id);
    if (!name) continue;
    const mapped = TMDB_GENRE_TO_PRESET[name] ?? name;
    if (!out.includes(mapped)) out.push(mapped);
  }
  return out;
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  "#39": "'",
};

/** Remove HTML tags and decode common entities (TVMaze summaries are HTML). */
export function stripHtml(html: string | null | undefined): string {
  if (!html) return "";
  return html
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/p>\s*<p[^>]*>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (entity, code: string) => {
      const lower = code.toLowerCase();
      if (lower in ENTITIES) return ENTITIES[lower];
      if (lower.startsWith("#x")) return String.fromCodePoint(parseInt(lower.slice(2), 16));
      if (lower.startsWith("#")) return String.fromCodePoint(parseInt(lower.slice(1), 10));
      return entity;
    })
    .replace(/\s+/g, " ")
    .trim();
}

function uniqueGenres(list: (string | null | undefined)[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const g = raw?.trim();
    if (!g) continue;
    const key = g.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(g);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Mapping: one upstream record -> SearchResult
// ---------------------------------------------------------------------------

/**
 * Cross-source prominence, used only to order exact-title matches.
 *
 * Both sources publish a popularity signal, but on different scales, so each
 * is mapped onto 0–100 where ~100 means "everyone has heard of it":
 *  - TVMaze: `show.weight` is already 0–100 (checked live, Dec 2026: Severance
 *    100, The Bear 99, the obscure 1988 Dirty Dancing series 20, an obscure
 *    1995 French miniseries 8), so it is used as-is (clamped). The search
 *    `score` is query relevance, not prominence, so it is ignored.
 *  - TMDB: `popularity` is unbounded (obscure ≈ 1–5, a well-known classic
 *    ≈ 15–60, a current blockbuster 100s), so it is squashed with
 *    100·(1 − e^(−p/45)): 5 → 11, 10 → 20, 20 → 36, 50 → 67, 100 → 89. A TMDB
 *    popularity of ~10 therefore lines up with a TVMaze weight of ~20, and a
 *    single trending spike cannot dwarf everything else.
 * A missing or invalid signal gives `null`, and ranking then falls back to the
 * stable interleave order. These are heuristics, not measurements: the TVMaze
 * side was checked against live weights, but the TMDB constant is an estimate
 * — if live ordering ever looks off, adjust `TMDB_POPULARITY_SCALE`.
 */
const TMDB_POPULARITY_SCALE = 45;
const clampProminence = (n: number) => Math.round(Math.min(100, Math.max(0, n)) * 10) / 10;

export function tmdbProminence(popularity: number | null | undefined): number | null {
  if (typeof popularity !== "number" || !Number.isFinite(popularity) || popularity < 0) return null;
  return clampProminence(100 * (1 - Math.exp(-popularity / TMDB_POPULARITY_SCALE)));
}

export function tvmazeProminence(weight: number | null | undefined): number | null {
  if (typeof weight !== "number" || !Number.isFinite(weight)) return null;
  return clampProminence(weight);
}

/**
 * `displayTitle` overrides TMDB's `title` — used when a result was found in another language
 * (TMDB then localizes `title`, and we keep the English one).
 */
export function mapTmdbMovie(item: TmdbMovie, genreNames: GenreNames, displayTitle?: string): SearchResult | null {
  const title = (displayTitle ?? item.title)?.trim();
  if (!title || typeof item.id !== "number") return null;
  const original = item.original_title?.trim();
  return {
    originalTitle: original && titleKey(original) !== titleKey(title) ? original : null,
    originalLanguage: cleanLanguageCode(item.original_language),
    externalSource: "tmdb",
    externalId: String(item.id),
    title,
    kind: KIND_BY_SOURCE.tmdb,
    year: yearFromDate(item.release_date),
    posterUrl: tmdbPosterUrl(item.poster_path),
    genres: resolveTmdbGenres(item.genre_ids, genreNames),
    summary: (item.overview ?? "").trim(),
    prominence: tmdbProminence(item.popularity),
  };
}

export function mapTVMazeShow(hit: TVMazeSearchHit): SearchResult | null {
  const show = hit.show;
  const title = show?.name?.trim();
  if (!show || !title || show.id == null) return null;
  return {
    externalSource: "tvmaze",
    externalId: String(show.id),
    title,
    kind: KIND_BY_SOURCE.tvmaze, // TV movies and adaptations on TVMaze stay "tv"
    originalTitle: null, // TVMaze's search gives only one name; alternate names (akas) need a request per show
    originalLanguage: languageFromTvmaze(show.language),
    originCountries: cleanCountries([show.network?.country?.code, show.webChannel?.country?.code]),
    year: yearFromDate(show.premiered),
    posterUrl: show.image?.original || show.image?.medium || null,
    genres: uniqueGenres((show.genres ?? []).map((g) => (g ? (TVMAZE_GENRE_TO_PRESET[g] ?? g) : g))),
    summary: stripHtml(show.summary),
    prominence: tvmazeProminence(show.weight),
  };
}

/** Map a raw TMDB search body. Tolerates a malformed body (returns []). */
export function normalizeTmdb(body: unknown, genreNames: GenreNames = buildGenreNames(null)): SearchResult[] {
  const results = (body as TmdbSearchResponse | null)?.results;
  if (!Array.isArray(results)) return [];
  return results
    .filter((r) => r && r.adult !== true)
    .map((r) => mapTmdbMovie(r, genreNames))
    .filter((r): r is SearchResult => r !== null);
}

/** Map a raw TVMaze search response body. Tolerates a malformed body. */
export function normalizeTVMaze(body: unknown): SearchResult[] {
  if (!Array.isArray(body)) return [];
  return (body as TVMazeSearchHit[])
    .map(mapTVMazeShow)
    .filter((r): r is SearchResult => r !== null);
}

// ---------------------------------------------------------------------------
// Merge: interleave, dedupe, rank, cap
// ---------------------------------------------------------------------------

export function resultKey(r: { externalSource: string; externalId: string | null }): string {
  return `${r.externalSource}:${r.externalId}`;
}

/** Higher is richer: a poster counts most, then a summary, then genres. */
export function richness(r: SearchResult): number {
  return (r.posterUrl ? 4 : 0) + (r.summary ? 2 : 0) + (r.genres.length > 0 ? 1 : 0);
}

/**
 * Collapse duplicates without ever hiding a real version of a title:
 *  1. same externalSource + externalId -> one record (the first);
 *  2. the same normalized title + year + kind from two DIFFERENT sources ->
 *     keep the richer record (poster, then summary, then genres).
 * Never merged: records of different kinds (a movie and a TV series called
 * "Dirty Dancing" both survive, even in the same year), and distinct ids from
 * the same source (TVMaze's US and UK "The Real Dirty Dancing", both 2022).
 * Because kind comes from the source (TMDB = movie, TVMaze = tv), rule 2
 * cannot fire with today's two sources; it is kept for any future source.
 */
export function dedupeResults(results: SearchResult[]): SearchResult[] {
  const byId = new Set<string>();
  const out: SearchResult[] = [];
  const byTitle = new Map<string, number>(); // title|year|kind|source -> index in out

  for (const r of results) {
    const idKey = resultKey(r);
    if (byId.has(idKey)) continue;
    byId.add(idKey);

    const titleKey = `${normalizeForMatch(r.title)}|${r.year ?? "?"}|${r.kind}`;
    const otherSourceKey = [...byTitle.keys()].find(
      (k) => k.startsWith(`${titleKey}|`) && !k.endsWith(`|${r.externalSource}`),
    );
    if (otherSourceKey === undefined) {
      byTitle.set(`${titleKey}|${r.externalSource}`, out.length);
      out.push(r);
    } else {
      const index = byTitle.get(otherSourceKey)!;
      if (richness(r) > richness(out[index])) out[index] = r;
    }
  }
  return out;
}

/** Alternate between lists, preserving each list's own order. */
export function interleave<T>(...lists: T[][]): T[] {
  const out: T[] = [];
  const longest = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < longest; i++) {
    for (const list of lists) {
      if (i < list.length) out.push(list[i]);
    }
  }
  return out;
}

/** 0 = exact title match, 1 = starts with the query, 2 = anything else. */
export function matchTier(title: string, query: string): 0 | 1 | 2 {
  const t = normalizeForMatch(title);
  const q = normalizeForMatch(query);
  if (!q) return 2;
  if (t === q) return 0;
  if (t.startsWith(q)) return 1;
  return 2;
}

/** Best match tier of a result's display title and its original title. */
export function resultTier(r: Pick<SearchResult, "title" | "originalTitle">, query: string): 0 | 1 | 2 {
  const display = matchTier(r.title, query);
  if (!r.originalTitle) return display;
  const original = matchTier(r.originalTitle, query);
  return (original < display ? original : display) as 0 | 1 | 2;
}

/**
 * Stable sort by match tier. Within the exact-title tier, results are ordered
 * by prominence (highest first), so a famous show outranks an obscure movie of
 * the same name — and vice versa (the 1987 Dirty Dancing film still leads the
 * 1988 series). Kinds are only ever ordered, never changed or merged.
 *
 * Prominence is used only when every exact match carries a signal; if any is
 * missing, the whole tier keeps the incoming (interleaved, movie-first) order,
 * because mixing "known" and "unknown" scores would not be a fair comparison.
 * Ties and every other tier also keep the incoming order.
 */
export function rankResults(results: SearchResult[], query: string): SearchResult[] {
  const ranked = results.map((r, i) => ({ r, i, tier: resultTier(r, query) }));
  const exact = ranked.filter((x) => x.tier === 0);
  const byProminence =
    exact.length > 1 && exact.every((x) => typeof x.r.prominence === "number");
  return ranked
    .sort(
      (a, b) =>
        a.tier - b.tier ||
        (byProminence && a.tier === 0 ? (b.r.prominence as number) - (a.r.prominence as number) : 0) ||
        a.i - b.i,
    )
    .map((x) => x.r);
}

/** Full pipeline for already-normalized lists from each source. */
export function mergeResults(
  query: string,
  movies: SearchResult[],
  shows: SearchResult[],
  limit = MAX_RESULTS,
): SearchResult[] {
  const merged = interleave(movies, shows).map(withSourceKind);
  return rankResults(dedupeResults(merged), query).slice(0, limit);
}

export type KindFilter = "all" | TitleKind;

export const KIND_FILTER_LABELS: Record<KindFilter, string> = {
  all: "All",
  movie: "Movies",
  tv: "TV",
};

/** Client-side All / Movies / TV filter over merged results (order kept). */
export function filterResultsByKind(results: SearchResult[], filter: KindFilter): SearchResult[] {
  return filter === "all" ? results : results.filter((r) => r.kind === filter);
}

export function countByKind(results: SearchResult[]): Record<KindFilter, number> {
  const movie = results.filter((r) => r.kind === "movie").length;
  return { all: results.length, movie, tv: results.length - movie };
}

/** Keys of results whose exact title also appears in the list as the other kind. */
export function titlesInBothKinds(results: SearchResult[]): Set<string> {
  const kinds = new Map<string, Set<TitleKind>>();
  for (const r of results) {
    const t = normalizeForMatch(r.title);
    if (!kinds.has(t)) kinds.set(t, new Set());
    kinds.get(t)!.add(r.kind);
  }
  return new Set(
    results.filter((r) => (kinds.get(normalizeForMatch(r.title))?.size ?? 0) > 1).map(resultKey),
  );
}

// ---------------------------------------------------------------------------
// Request validation and partial-failure handling
// ---------------------------------------------------------------------------

export type QueryCheck = { ok: true; query: string } | { ok: false; error: string };

export function validateQuery(raw: string | null | undefined): QueryCheck {
  const query = (raw ?? "").replace(/\s+/g, " ").trim();
  if (query.length < MIN_QUERY_LENGTH) {
    return { ok: false, error: `Type at least ${MIN_QUERY_LENGTH} characters to search.` };
  }
  if (query.length > MAX_QUERY_LENGTH) {
    return { ok: false, error: `Keep searches under ${MAX_QUERY_LENGTH} characters.` };
  }
  return { ok: true, query };
}

/** What happened when one source was asked. */
export type SourceOutcome =
  | { ok: true; results: SearchResult[] }
  | { ok: false; reason: "failed" | "not-configured"; error: string };

/** Per-source status reported to the UI, so a dead upstream is never silent. */
export type SourceStatus =
  | { status: "ok"; count: number }
  | { status: "failed"; message: string }
  | { status: "not-configured"; message: string };

export const SOURCE_MESSAGES = {
  tmdb: {
    failed: "Movie results are unavailable right now (TMDB didn't respond).",
    "not-configured": "Movie search isn't configured yet.",
    zero: "TMDB found no movies for this search.",
  },
  tvmaze: {
    failed: "TV results are unavailable right now (TVMaze didn't respond).",
    "not-configured": "TV search isn't configured.",
    zero: "TVMaze found no TV shows for this search.",
  },
} as const satisfies Record<SearchSource, Record<"failed" | "not-configured" | "zero", string>>;

export interface SearchSuccessBody {
  query: string;
  results: SearchResult[];
  /** true when a source failed or isn't configured and only the other's results are included. */
  partial: boolean;
  failedSources: SearchSource[];
  /** Outcome per source: ok with N results (N may be 0), failed, or not configured. */
  sources: Record<SearchSource, SourceStatus>;
}

export interface SearchErrorBody {
  error: string;
  failedSources?: SearchSource[];
  sources?: Record<SearchSource, SourceStatus>;
}

export type SearchResponse =
  | { status: 200; body: SearchSuccessBody }
  | { status: 400 | 502; body: SearchErrorBody };

function statusFor(source: SearchSource, outcome: SourceOutcome): SourceStatus {
  if (outcome.ok) return { status: "ok", count: outcome.results.length };
  return { status: outcome.reason, message: SOURCE_MESSAGES[source][outcome.reason] };
}

/** Combine both sources' outcomes into the API response. */
export function combineOutcomes(
  query: string,
  tmdb: SourceOutcome,
  tvmaze: SourceOutcome,
): SearchResponse {
  const sources: Record<SearchSource, SourceStatus> = {
    tmdb: statusFor("tmdb", tmdb),
    tvmaze: statusFor("tvmaze", tvmaze),
  };
  const failedSources = SEARCH_SOURCES.filter((s) => sources[s].status !== "ok");

  if (failedSources.length === SEARCH_SOURCES.length) {
    return {
      status: 502,
      body: {
        error: "Search is unavailable right now — neither TMDB nor TVMaze could be searched. Try again in a moment.",
        failedSources,
        sources,
      },
    };
  }

  const results = mergeResults(query, tmdb.ok ? tmdb.results : [], tvmaze.ok ? tvmaze.results : []);
  return {
    status: 200,
    body: { query, results, partial: failedSources.length > 0, failedSources, sources },
  };
}

/** One short line per source that returned zero or couldn't be searched. */
export function sourceNotes(sources: Record<SearchSource, SourceStatus> | undefined): string[] {
  if (!sources) return [];
  return SEARCH_SOURCES.flatMap((s) => {
    const st = sources[s];
    if (!st) return [];
    if (st.status === "ok") return st.count === 0 ? [SOURCE_MESSAGES[s].zero] : [];
    return [st.message];
  });
}

// ---------------------------------------------------------------------------
// Seasons pre-fill
// ---------------------------------------------------------------------------

export interface SeasonDraft {
  seasonNumber: number;
  /** null when TVMaze has not announced the episode count. */
  episodesTotal: number | null;
  episodesWatched: 0;
  watched: false;
  verdict: null;
  note: "";
}

/**
 * Build pre-filled seasons from TVMaze season + episode data.
 * episodesTotal = the season's episodeOrder, else the number of listed
 * episodes in that season, else null (unannounced). Specials without an
 * episode number are not counted. Season numbers below 1 are skipped.
 */
export function mapSeasons(seasons: unknown, episodes: unknown): SeasonDraft[] {
  if (!Array.isArray(seasons)) return [];
  const counts = new Map<number, number>();
  if (Array.isArray(episodes)) {
    for (const ep of episodes as TVMazeEpisode[]) {
      if (typeof ep?.season !== "number" || ep.number == null) continue;
      counts.set(ep.season, (counts.get(ep.season) ?? 0) + 1);
    }
  }

  const seen = new Set<number>();
  return (seasons as TVMazeSeason[])
    .filter((s): s is TVMazeSeason & { number: number } => typeof s?.number === "number" && s.number >= 1)
    .filter((s) => (seen.has(s.number) ? false : (seen.add(s.number), true)))
    .sort((a, b) => a.number - b.number)
    .map((s) => {
      const order = typeof s.episodeOrder === "number" && s.episodeOrder > 0 ? s.episodeOrder : null;
      const counted = counts.get(s.number) ?? 0;
      return {
        seasonNumber: s.number,
        episodesTotal: order ?? (counted > 0 ? counted : null),
        episodesWatched: 0,
        watched: false,
        verdict: null,
        note: "",
      };
    });
}

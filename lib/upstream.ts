/**
 * Server-side upstream calls for title search. Do not import from client code.
 *
 * Each upstream body is cached on the server with `use cache` + `cacheLife`
 * (the Cache Components replacement for fetch `revalidate`): searches and
 * seasons for about an hour, TMDB's genre list for about a day. Failures
 * throw and are not cached. TMDB credentials are read inside the cached
 * functions from the environment, so they never become part of a cache key
 * and never leave the server.
 */
import { cacheLife } from "next/cache";
import {
  buildGenreNames,
  mapSeasons,
  normalizeTmdb,
  normalizeTVMaze,
  type GenreNames,
  type SearchResult,
  type SeasonDraft,
  type SourceOutcome,
} from "./search";
import { mapUpcoming, type UpcomingInfo } from "./upcoming";
import { authorizeTmdbRequest, resolveTmdbAuth } from "./tmdb-auth";

export const UPSTREAM_TIMEOUT_MS = 5000;

const TMDB = "https://api.themoviedb.org/3";
const TVMAZE = "https://api.tvmaze.com";

export class UpstreamNotFoundError extends Error {}
export class NotConfiguredError extends Error {}

async function getJson(url: string, headers: Record<string, string> = { Accept: "application/json" }) {
  const res = await fetch(url, { signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS), headers });
  if (res.status === 404) return { status: 404, body: null as unknown };
  if (!res.ok) throw new Error(`Upstream responded ${res.status}`);
  return { status: res.status, body: (await res.json()) as unknown };
}

/** GET a public JSON URL; cached for ~1 hour per URL. */
async function cachedJson(url: string): Promise<{ status: number; body: unknown }> {
  "use cache";
  cacheLife("hours");
  return getJson(url);
}

/** GET a public JSON URL; cached for about a day per URL (upcoming-season checks). */
async function cachedJsonDaily(url: string): Promise<{ status: number; body: unknown }> {
  "use cache";
  cacheLife("days");
  return getJson(url);
}

/** GET a TMDB path (credentials added here, not in the cache key); ~1 hour. */
async function cachedTmdbJson(pathAndQuery: string): Promise<unknown> {
  "use cache";
  cacheLife("hours");
  const auth = resolveTmdbAuth();
  if (!auth) throw new NotConfiguredError("TMDB credentials are not set");
  const { url, headers } = authorizeTmdbRequest(`${TMDB}${pathAndQuery}`, auth);
  return (await getJson(url, headers)).body;
}

/** TMDB's movie genre list, cached ~1 day. */
async function cachedTmdbGenreList(): Promise<unknown> {
  "use cache";
  cacheLife("days");
  const auth = resolveTmdbAuth();
  if (!auth) throw new NotConfiguredError("TMDB credentials are not set");
  const { url, headers } = authorizeTmdbRequest(`${TMDB}/genre/movie/list?language=en-US`, auth);
  return (await getJson(url, headers)).body;
}

export function isTmdbConfigured(): boolean {
  return resolveTmdbAuth() !== null;
}

export function tmdbSearchPath(query: string): string {
  return `/search/movie?query=${encodeURIComponent(query)}&include_adult=false&language=en-US&page=1`;
}

export function tvmazeSearchUrl(query: string): string {
  return `${TVMAZE}/search/shows?q=${encodeURIComponent(query)}`;
}

/** Genre id -> name map; falls back to the static map if the list request fails. */
export async function getTmdbGenreNames(): Promise<GenreNames> {
  try {
    return buildGenreNames(await cachedTmdbGenreList());
  } catch (error) {
    console.warn("[search] TMDB genre list unavailable, using built-in names:", error);
    return buildGenreNames(null);
  }
}

export async function searchTmdb(query: string): Promise<SearchResult[]> {
  const [body, genres] = await Promise.all([
    cachedTmdbJson(tmdbSearchPath(query)),
    getTmdbGenreNames(),
  ]);
  return normalizeTmdb(body, genres);
}

export async function searchTVMaze(query: string): Promise<SearchResult[]> {
  const { body } = await cachedJson(tvmazeSearchUrl(query));
  return normalizeTVMaze(body);
}

/** Run a source search and turn any throw (error, timeout) into an outcome. */
export async function settle(run: () => Promise<SearchResult[]>): Promise<SourceOutcome> {
  try {
    return { ok: true, results: await run() };
  } catch (error) {
    return {
      ok: false,
      reason: "failed",
      error: error instanceof Error ? error.message : "Request failed",
    };
  }
}

/** Pre-filled seasons for a TVMaze show. Throws UpstreamNotFoundError for an unknown id. */
export async function fetchShowSeasons(tvmazeId: string): Promise<SeasonDraft[]> {
  const { status, body } = await cachedJson(
    `${TVMAZE}/shows/${encodeURIComponent(tvmazeId)}?embed[]=seasons&embed[]=episodes`,
  );
  if (status === 404) throw new UpstreamNotFoundError(`No TVMaze show ${tvmazeId}`);
  const embedded = (body as { _embedded?: { seasons?: unknown; episodes?: unknown } } | null)
    ?._embedded;
  return mapSeasons(embedded?.seasons ?? [], embedded?.episodes ?? []);
}

/**
 * Season premiere dates and the next unaired episode for a TVMaze show, cached ~1 day.
 * Throws UpstreamNotFoundError for an unknown id; any other failure throws and is not cached.
 */
export async function fetchShowUpcoming(tvmazeId: string): Promise<UpcomingInfo> {
  const { status, body } = await cachedJsonDaily(
    `${TVMAZE}/shows/${encodeURIComponent(tvmazeId)}?embed[]=seasons&embed[]=nextepisode`,
  );
  if (status === 404) throw new UpstreamNotFoundError(`No TVMaze show ${tvmazeId}`);
  const embedded = (body as { _embedded?: { seasons?: unknown; nextepisode?: unknown } } | null)?._embedded;
  return mapUpcoming(embedded?.seasons ?? [], embedded?.nextepisode ?? null);
}

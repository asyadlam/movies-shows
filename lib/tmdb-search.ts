/**
 * TMDB movie search with original-title retries. Pure orchestration: the caller supplies `getBody`
 * (the cached, authorized TMDB request), so this runs without Next or the network in tests.
 */
import { titleKey } from "./language";
import { mapTmdbMovie, normalizeTmdb, type GenreNames, type SearchResult, type TmdbMovie } from "./search";

/** Languages tried, in order, when the en-US search has no exact-title match. */
export const TMDB_RETRY_LANGUAGES = ["fr-FR", "ko-KR", "it-IT"] as const;
/** How many retry hits get an extra request for their English title. */
export const MAX_ENGLISH_TITLE_LOOKUPS = 3;

export function tmdbSearchPath(query: string, language = "en-US"): string {
  return `/search/movie?query=${encodeURIComponent(query)}&include_adult=false&language=${language}&page=1`;
}

export const tmdbMovieDetailPath = (id: number) => `/movie/${id}?language=en-US`;

const rawResults = (body: unknown): TmdbMovie[] => {
  const list = (body as { results?: TmdbMovie[] } | null)?.results;
  return Array.isArray(list) ? list.filter((m) => m && m.adult !== true) : [];
};

/** Movies whose title OR original title equals the query (accents and punctuation ignored; Hangul as-is). */
export function exactTitleHits(movies: TmdbMovie[], query: string): TmdbMovie[] {
  const q = titleKey(query);
  return movies.filter((m) => [m.title, m.original_title].some((t) => !!t && titleKey(t) === q));
}

/**
 * The en-US search runs first. If nothing in it is an exact title match (on title or original title), the
 * same query is retried in fr-FR, ko-KR, it-IT — in that order, stopping at the first language that produces
 * an exact match — and the exact hits are merged in by TMDB id with their English display title (TMDB
 * localizes `title` in a retry, so the English one is fetched; the original title is kept on the result).
 * A retry or lookup that fails is ignored: the en-US results are still a valid answer, so the source stays "ok".
 * The first (en-US) request's failure propagates, as before.
 */
export async function searchTmdbMovies(
  query: string,
  genres: GenreNames,
  getBody: (pathAndQuery: string) => Promise<unknown>,
): Promise<SearchResult[]> {
  const body = await getBody(tmdbSearchPath(query));
  const base = normalizeTmdb(body, genres);
  if (exactTitleHits(rawResults(body), query).length > 0) return base;

  const have = new Set(base.map((r) => r.externalId));
  for (const language of TMDB_RETRY_LANGUAGES) {
    let hits: TmdbMovie[];
    try {
      hits = exactTitleHits(rawResults(await getBody(tmdbSearchPath(query, language))), query);
    } catch (error) {
      console.warn(`[search] TMDB ${language} retry failed for "${query}":`, error);
      continue;
    }
    if (hits.length === 0) continue;
    const merged: SearchResult[] = [];
    let lookups = 0;
    for (const m of hits) {
      if (typeof m.id !== "number" || have.has(String(m.id))) continue;
      let english: string | undefined;
      if (lookups++ < MAX_ENGLISH_TITLE_LOOKUPS) {
        try {
          english = ((await getBody(tmdbMovieDetailPath(m.id))) as { title?: string } | null)?.title?.trim() || undefined;
        } catch {
          english = undefined;
        }
      }
      const mapped = mapTmdbMovie(m, genres, english);
      if (mapped) merged.push(mapped);
    }
    return [...base, ...merged];
  }
  return base;
}

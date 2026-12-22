/** Browser-side fetchers for enrichment: this site's own /api routes only (no TMDB token here). */
import type { SearchErrorBody, SearchSuccessBody, SeasonDraft } from "./search";
import type { EnrichDeps, SearchOutcome } from "./enrich";

export async function fetchSearch(query: string, signal?: AbortSignal): Promise<SearchOutcome> {
  try {
    const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`, { signal });
    const body = (await res.json().catch(() => null)) as SearchSuccessBody | SearchErrorBody | null;
    if (!res.ok || !body || !("results" in body)) {
      const error = body && "error" in body && body.error ? body.error : "Search failed.";
      return { ok: false, error };
    }
    return { ok: true, body };
  } catch (error) {
    if (signal?.aborted) throw error;
    return { ok: false, error: "Couldn't reach search." };
  }
}

export async function fetchSeasonDrafts(tvmazeId: string, signal?: AbortSignal): Promise<SeasonDraft[] | null> {
  try {
    const res = await fetch(`/api/shows/${encodeURIComponent(tvmazeId)}/seasons`, { signal });
    const body = (await res.json().catch(() => null)) as { seasons?: SeasonDraft[] } | null;
    return res.ok && body && Array.isArray(body.seasons) ? body.seasons : null;
  } catch (error) {
    if (signal?.aborted) throw error;
    return null;
  }
}

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

export const browserEnrichDeps: EnrichDeps = { search: fetchSearch, seasons: fetchSeasonDrafts, sleep };

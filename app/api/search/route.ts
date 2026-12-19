import type { NextRequest } from "next/server";
import { combineOutcomes, validateQuery, type SourceOutcome } from "@/lib/search";
import { isTmdbConfigured, searchTmdb, searchTVMaze, settle } from "@/lib/upstream";

/**
 * GET /api/search?q=<text>
 * Queries TMDB (movies) and TVMaze (TV) in parallel and returns one
 * normalized, deduped, ranked list (max 12), plus a per-source outcome
 * (`sources`): ok with N results, failed, or not configured. If one source
 * can't be searched, the other's results come back with `partial: true`.
 */
export async function GET(request: NextRequest) {
  const check = validateQuery(request.nextUrl.searchParams.get("q"));
  if (!check.ok) {
    return Response.json({ error: check.error }, { status: 400 });
  }

  const tmdbPromise: Promise<SourceOutcome> = isTmdbConfigured()
    ? settle(() => searchTmdb(check.query))
    : Promise.resolve({
        ok: false,
        reason: "not-configured",
        error: "TMDB_READ_ACCESS_TOKEN / TMDB_API_KEY not set",
      });
  const [tmdb, tvmaze] = await Promise.all([tmdbPromise, settle(() => searchTVMaze(check.query))]);

  if (!tmdb.ok) console.warn(`[search] TMDB ${tmdb.reason} for "${check.query}": ${tmdb.error}`);
  if (!tvmaze.ok) console.warn(`[search] TVMaze failed for "${check.query}": ${tvmaze.error}`);

  const { status, body } = combineOutcomes(check.query, tmdb, tvmaze);
  return Response.json(body, { status });
}

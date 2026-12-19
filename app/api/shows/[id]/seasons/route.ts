import type { NextRequest } from "next/server";
import { fetchShowSeasons, UpstreamNotFoundError } from "@/lib/upstream";

/**
 * GET /api/shows/<tvmazeId>/seasons
 * Pre-filled seasons for a TVMaze show: seasonNumber, episodesTotal (null when
 * unannounced), episodesWatched 0, watched false, verdict null, note "".
 * A show with no season data returns { seasons: [] }.
 */
export async function GET(_request: NextRequest, ctx: RouteContext<"/api/shows/[id]/seasons">) {
  const { id } = await ctx.params;
  if (!/^\d{1,9}$/.test(id)) {
    return Response.json({ error: "Show id must be a TVMaze numeric id." }, { status: 400 });
  }
  try {
    const seasons = await fetchShowSeasons(id);
    return Response.json({ tvmazeId: Number(id), seasons });
  } catch (error) {
    if (error instanceof UpstreamNotFoundError) {
      return Response.json({ error: "TVMaze has no show with that id." }, { status: 404 });
    }
    console.warn(`[seasons] TVMaze failed for show ${id}:`, error);
    return Response.json(
      { error: "Couldn't load seasons from TVMaze right now. Try again in a moment." },
      { status: 502 },
    );
  }
}

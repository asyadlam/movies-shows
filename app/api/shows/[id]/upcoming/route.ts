import type { NextRequest } from "next/server";
import { fetchShowUpcoming, UpstreamNotFoundError } from "@/lib/upstream";

/**
 * GET /api/shows/<tvmazeId>/upcoming
 * The show's seasons with premiere dates and episode counts (null when TVMaze hasn't announced
 * them) plus the next unaired episode, or null. Cached on the server for about a day.
 * A TVMaze failure is a clean 502 { error, couldntCheck: true } — the client shows "couldn't check".
 */
export async function GET(_request: NextRequest, ctx: RouteContext<"/api/shows/[id]/upcoming">) {
  const { id } = await ctx.params;
  if (!/^\d{1,9}$/.test(id)) {
    return Response.json({ error: "Show id must be a TVMaze numeric id." }, { status: 400 });
  }
  try {
    const info = await fetchShowUpcoming(id);
    return Response.json({ tvmazeId: Number(id), ...info });
  } catch (error) {
    if (error instanceof UpstreamNotFoundError) {
      return Response.json({ error: "TVMaze has no show with that id.", couldntCheck: true }, { status: 404 });
    }
    console.warn(`[upcoming] TVMaze failed for show ${id}:`, error);
    return Response.json(
      { error: "Couldn't check TVMaze for new seasons right now.", couldntCheck: true },
      { status: 502 },
    );
  }
}

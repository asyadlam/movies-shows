import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import tvmazeSeverance from "./fixtures/tvmaze-search-severance.json";
import tmdbInception from "./fixtures/tmdb-search-inception.json";
import severanceEmbed from "./fixtures/tvmaze-show-severance-embed.json";
import { mapSeasons, normalizeTmdb, normalizeTVMaze } from "@/lib/search";

// Replace the network layer; the route handlers and lib/search run for real.
const upstream = vi.hoisted(() => ({
  isTmdbConfigured: vi.fn(),
  searchTmdb: vi.fn(),
  searchTVMaze: vi.fn(),
  fetchShowSeasons: vi.fn(),
  fetchShowUpcoming: vi.fn(),
}));

vi.mock("@/lib/upstream", async () => {
  class UpstreamNotFoundError extends Error {}
  return {
    ...upstream,
    UpstreamNotFoundError,
    settle: async (run: () => Promise<unknown>) => {
      try {
        return { ok: true, results: await run() };
      } catch (error) {
        return { ok: false, reason: "failed", error: String(error) };
      }
    },
  };
});

const { GET: searchGET } = await import("@/app/api/search/route");
const { GET: seasonsGET } = await import("@/app/api/shows/[id]/seasons/route");
const { GET: upcomingGET } = await import("@/app/api/shows/[id]/upcoming/route");
const { UpstreamNotFoundError } = await import("@/lib/upstream");

const req = (url: string) => new NextRequest(new URL(url, "http://localhost"));

beforeEach(() => {
  vi.clearAllMocks();
  upstream.isTmdbConfigured.mockReturnValue(true);
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("GET /api/search", () => {
  it("returns 400 with a clean message for a missing or 1-character q", async () => {
    for (const url of ["/api/search", "/api/search?q=", "/api/search?q=a"]) {
      const res = await searchGET(req(url));
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "Type at least 2 characters to search." });
    }
    expect(upstream.searchTmdb).not.toHaveBeenCalled();
  });

  it("without a TMDB key: TV results, partial flag, tmdb not-configured — TMDB never called", async () => {
    upstream.isTmdbConfigured.mockReturnValue(false);
    upstream.searchTVMaze.mockResolvedValue(normalizeTVMaze(tvmazeSeverance));
    const res = await searchGET(req("/api/search?q=severance"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(upstream.searchTmdb).not.toHaveBeenCalled();
    expect(body).toMatchObject({
      partial: true,
      failedSources: ["tmdb"],
      sources: {
        tmdb: { status: "not-configured", message: "Movie search isn't configured yet." },
        tvmaze: { status: "ok", count: 3 },
      },
    });
    expect(body.results[0]).toMatchObject({ title: "Severance", externalSource: "tvmaze" });
  });

  it("returns TVMaze results with partial: true when TMDB times out", async () => {
    upstream.searchTmdb.mockRejectedValue(new Error("TimeoutError"));
    upstream.searchTVMaze.mockResolvedValue(normalizeTVMaze(tvmazeSeverance));
    const body = await (await searchGET(req("/api/search?q=severance"))).json();
    expect(body).toMatchObject({ partial: true, failedSources: ["tmdb"], sources: { tmdb: { status: "failed" } } });
  });

  it("reports a source that answered with zero results as ok/0, not failed", async () => {
    upstream.searchTmdb.mockResolvedValue([]);
    upstream.searchTVMaze.mockResolvedValue(normalizeTVMaze(tvmazeSeverance));
    const body = await (await searchGET(req("/api/search?q=severance"))).json();
    expect(body).toMatchObject({ partial: false, failedSources: [], sources: { tmdb: { status: "ok", count: 0 } } });
  });

  it("returns 502 with per-source reasons when both sources fail", async () => {
    upstream.searchTmdb.mockRejectedValue(new Error("down"));
    upstream.searchTVMaze.mockRejectedValue(new Error("down"));
    const res = await searchGET(req("/api/search?q=dark"));
    expect(res.status).toBe(502);
    expect((await res.json()).failedSources).toEqual(["tmdb", "tvmaze"]);
  });

  it("merges both sources when both succeed (Inception 2010 first)", async () => {
    upstream.searchTmdb.mockResolvedValue(normalizeTmdb(tmdbInception));
    upstream.searchTVMaze.mockResolvedValue(normalizeTVMaze(tvmazeSeverance));
    const body = await (await searchGET(req("/api/search?q=inception"))).json();
    expect(body.partial).toBe(false);
    expect(body.results[0]).toMatchObject({ title: "Inception", year: 2010, kind: "movie", externalSource: "tmdb" });
    expect(body.sources).toEqual({ tmdb: { status: "ok", count: 3 }, tvmaze: { status: "ok", count: 3 } });
  });
});

describe("GET /api/shows/[id]/seasons", () => {
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

  it("returns pre-filled seasons", async () => {
    upstream.fetchShowSeasons.mockResolvedValue(
      mapSeasons(severanceEmbed._embedded.seasons, severanceEmbed._embedded.episodes),
    );
    const res = await seasonsGET(req("/api/shows/44933/seasons"), ctx("44933"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.seasons.map((s: { episodesTotal: number | null }) => s.episodesTotal)).toEqual([9, 10, null]);
  });

  it("returns an empty list (not an error) for a show with no season data", async () => {
    upstream.fetchShowSeasons.mockResolvedValue([]);
    const res = await seasonsGET(req("/api/shows/1/seasons"), ctx("1"));
    expect(res.status).toBe(200);
    expect((await res.json()).seasons).toEqual([]);
  });

  it("rejects a non-numeric id and reports unknown shows / upstream failures cleanly", async () => {
    expect((await seasonsGET(req("/api/shows/abc/seasons"), ctx("abc"))).status).toBe(400);
    upstream.fetchShowSeasons.mockRejectedValueOnce(new UpstreamNotFoundError("nope"));
    expect((await seasonsGET(req("/api/shows/999999999/seasons"), ctx("999999999"))).status).toBe(404);
    upstream.fetchShowSeasons.mockRejectedValueOnce(new Error("timeout"));
    expect((await seasonsGET(req("/api/shows/5/seasons"), ctx("5"))).status).toBe(502);
  });
});

describe("GET /api/shows/[id]/upcoming", () => {
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

  it("returns seasons with premiere dates and the next episode", async () => {
    upstream.fetchShowUpcoming.mockResolvedValue({
      seasons: [{ seasonNumber: 3, premiereDate: null, episodeCount: null }],
      nextEpisode: { season: 3, episode: 1, airdate: "2027-03-14" },
    });
    const res = await upcomingGET(req("/api/shows/44933/upcoming"), ctx("44933"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      tvmazeId: 44933,
      seasons: [{ seasonNumber: 3, premiereDate: null, episodeCount: null }],
      nextEpisode: { season: 3, episode: 1, airdate: "2027-03-14" },
    });
  });

  it("rejects a bad id; unknown show and TVMaze failure are clean couldn't-check responses", async () => {
    expect((await upcomingGET(req("/api/shows/x/upcoming"), ctx("x"))).status).toBe(400);
    upstream.fetchShowUpcoming.mockRejectedValueOnce(new UpstreamNotFoundError("nope"));
    expect((await upcomingGET(req("/api/shows/9/upcoming"), ctx("9"))).status).toBe(404);
    upstream.fetchShowUpcoming.mockRejectedValueOnce(new Error("timeout"));
    const res = await upcomingGET(req("/api/shows/5/upcoming"), ctx("5"));
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ couldntCheck: true });
  });
});

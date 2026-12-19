import { describe, expect, it } from "vitest";
import tvmazeSeverance from "./fixtures/tvmaze-search-severance.json";
import severanceEmbed from "./fixtures/tvmaze-show-severance-embed.json";
import tmdbDark from "./fixtures/tmdb-search-dark.json";
import { mapSeasons, normalizeTmdb, normalizeTVMaze } from "@/lib/search";
import {
  blankManualDraft,
  buildLibraryEntry,
  draftFromResult,
  isInLibrary,
  libraryKeys,
  parseYear,
} from "@/lib/add-title";
import { demoTitles } from "@/lib/demo-data";

const opts = { id: "local-test", createdAt: "2026-12-19T21:00:00.000Z" };

describe("library membership (the “In your library” badge)", () => {
  const keys = libraryKeys(demoTitles);

  it("flags a search result already in the demo library by source + id", () => {
    const [severance, other] = normalizeTVMaze(tvmazeSeverance);
    expect(isInLibrary(keys, severance)).toBe(true); // demo Severance is TVMaze 44933
    expect(isInLibrary(keys, other)).toBe(false);
  });

  it("never treats manual entries as duplicates", () => {
    expect(isInLibrary(keys, { externalSource: "manual", externalId: null })).toBe(false);
  });
});

describe("buildLibraryEntry", () => {
  it("adds a TVMaze show with its pre-filled seasons, new id and createdAt", () => {
    const [severance] = normalizeTVMaze(tvmazeSeverance);
    const draft = { ...draftFromResult(severance), status: "watching" as const, rating: 4 };
    const seasons = mapSeasons(severanceEmbed._embedded.seasons, severanceEmbed._embedded.episodes);
    const { title, seasons: built } = buildLibraryEntry(draft, seasons, opts);
    expect(title).toMatchObject({
      id: "local-test",
      createdAt: opts.createdAt,
      externalSource: "tvmaze",
      externalId: "44933",
      kind: "tv",
      year: 2022,
      status: "watching",
      rating: 4,
      posterSource: "TVMaze API (static.tvmaze.com)",
      nextUp: false,
    });
    expect(built.map((s) => [s.id, s.titleId, s.seasonNumber, s.episodesTotal])).toEqual([
      ["local-test-s1", "local-test", 1, 9],
      ["local-test-s2", "local-test", 2, 10],
      ["local-test-s3", "local-test", 3, null],
    ]);
  });

  it("credits TMDB posters as \"TMDB\" and drops seasons for movies", () => {
    const [knight] = normalizeTmdb(tmdbDark);
    const { title, seasons } = buildLibraryEntry(draftFromResult(knight), [], opts);
    expect(title).toMatchObject({ externalSource: "tmdb", externalId: "155", kind: "movie" });
    expect(title.posterSource).toBe("TMDB");
    expect(seasons).toEqual([]);
  });

  it("only keeps Next up and drops the watch date for Want to Watch rules", () => {
    const base = { ...blankManualDraft(), title: "  Past Lives  ", nextUp: true, dateWatched: "2026-01-01" };
    const want = buildLibraryEntry({ ...base, status: "want-to-watch" }, [], opts).title;
    expect(want).toMatchObject({ title: "Past Lives", nextUp: true, dateWatched: null });
    const watched = buildLibraryEntry({ ...base, status: "watched" }, [], opts).title;
    expect(watched).toMatchObject({ nextUp: false, dateWatched: "2026-01-01" });
  });

  it("files API results by their source's kind, whatever the draft says", () => {
    const [knight] = normalizeTmdb(tmdbDark);
    const tampered = { ...draftFromResult(knight), kind: "tv" as const };
    expect(buildLibraryEntry(tampered, [], opts).title.kind).toBe("movie");
    const manualTv = { ...blankManualDraft(), title: "Home series", kind: "tv" as const };
    expect(buildLibraryEntry(manualTv, [], opts).title.kind).toBe("tv");
  });

  it("makes a manual entry with no poster and no external id", () => {
    const { title } = buildLibraryEntry(
      { ...blankManualDraft(), title: "Home video", genres: ["Documentary", "Documentary", " "] },
      [],
      opts,
    );
    expect(title).toMatchObject({
      externalSource: "manual",
      externalId: null,
      posterUrl: null,
      posterSource: null,
      genres: ["Documentary"],
      year: null,
    });
  });

  it("parses typed years strictly", () => {
    expect(parseYear("2024")).toBe(2024);
    expect(parseYear("")).toBeNull();
    expect(parseYear("24")).toBeNull();
    expect(parseYear("1500")).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import tmdbInception from "./fixtures/tmdb-search-inception.json";
import tmdbDark from "./fixtures/tmdb-search-dark.json";
import tmdbDirtyDancing from "./fixtures/tmdb-search-dirty-dancing.json";
import tmdbGenreList from "./fixtures/tmdb-genre-movie-list.json";
import tmdbSeverance from "./fixtures/tmdb-search-severance.json";
import tmdbTheBear from "./fixtures/tmdb-search-the-bear.json";
import tvmazeTheBear from "./fixtures/tvmaze-search-the-bear.json";
import tvmazeDark from "./fixtures/tvmaze-search-dark.json";
import tvmazeDirtyDancing from "./fixtures/tvmaze-search-dirty-dancing.json";
import tvmazeSeverance from "./fixtures/tvmaze-search-severance.json";
import severanceEmbed from "./fixtures/tvmaze-show-severance-embed.json";
import {
  buildGenreNames,
  combineOutcomes,
  countByKind,
  dedupeResults,
  filterResultsByKind,
  interleave,
  mapSeasons,
  mapTmdbMovie,
  mapTVMazeShow,
  matchTier,
  MAX_RESULTS,
  mergeResults,
  normalizeTmdb,
  normalizeTVMaze,
  rankResults,
  resolveTmdbGenres,
  sourceNotes,
  stripHtml,
  titlesInBothKinds,
  tmdbPosterUrl,
  tmdbProminence,
  tvmazeProminence,
  validateQuery,
  yearFromDate,
  type SearchResult,
  type SourceOutcome,
} from "@/lib/search";

const result = (over: Partial<SearchResult>): SearchResult => ({
  externalSource: "tvmaze",
  externalId: "1",
  title: "Untitled",
  kind: "tv",
  year: 2020,
  posterUrl: null,
  genres: [],
  summary: "",
  ...over,
});

const liveGenres = buildGenreNames(tmdbGenreList);

describe("TMDB mapping", () => {
  const mapped = normalizeTmdb(tmdbInception, liveGenres);

  it("maps a TMDB search result into SearchResult", () => {
    expect(mapped[0]).toEqual({
      externalSource: "tmdb",
      externalId: "27205",
      title: "Inception",
      kind: "movie",
      year: 2010,
      posterUrl: "https://image.tmdb.org/t/p/w500/fixtureInceptionPoster.jpg",
      genres: ["Action", "Sci-Fi", "Adventure"],
      prominence: 50.3, // from the fixture's TMDB popularity via tmdbProminence
      originalTitle: null,
      originalLanguage: "en",
      summary:
        "Cobb, a skilled thief who commits corporate espionage by infiltrating the subconscious of his targets, is offered a chance to regain his old life as payment for a task considered to be impossible.",
    });
  });

  it("builds w500 poster URLs and uses null when poster_path is null", () => {
    expect(tmdbPosterUrl("/abc123.jpg")).toBe("https://image.tmdb.org/t/p/w500/abc123.jpg");
    expect(tmdbPosterUrl(null)).toBeNull();
    expect(tmdbPosterUrl("")).toBeNull();
    expect(tmdbPosterUrl("https://evil.example/x.jpg")).toBeNull();
    expect(mapped.find((r) => r.title === "Inception: The Cobol Job")?.posterUrl).toBeNull();
  });

  it("uses null, never a guessed year, for an empty or missing release_date", () => {
    expect(mapped.find((r) => r.title === "Inception: Jump Right Into the Action")?.year).toBeNull();
    expect(mapTmdbMovie({ id: 1, title: "No date" }, liveGenres)?.year).toBeNull();
    expect(yearFromDate("2019-11-22")).toBe(2019);
    expect(yearFromDate("soon")).toBeNull();
  });

  it("drops results with no title or id, and adult results", () => {
    expect(mapped.map((r) => r.title)).toEqual([
      "Inception",
      "Inception: The Cobol Job",
      "Inception: Jump Right Into the Action",
    ]);
    expect(mapTmdbMovie({ title: "No id" }, liveGenres)).toBeNull();
  });

  it("tolerates malformed bodies", () => {
    expect(normalizeTmdb(null)).toEqual([]);
    expect(normalizeTmdb({ results: "nope" })).toEqual([]);
  });
});

describe("TMDB genre resolution", () => {
  it("resolves genre_ids to names, mapping Science Fiction onto the Sci-Fi chip", () => {
    expect(resolveTmdbGenres([878, 28, 53], liveGenres)).toEqual(["Sci-Fi", "Action", "Thriller"]);
  });

  it("keeps unmapped TMDB names as custom genres and drops unknown ids", () => {
    expect(resolveTmdbGenres([10751, 37, 424242, 99999], liveGenres)).toEqual([
      "Family",
      "Western",
      "Fixture Genre",
    ]);
    expect(normalizeTmdb(tmdbInception, liveGenres)[2].genres).toEqual(["Documentary"]);
  });

  it("falls back to the built-in map when the genre list is unavailable", () => {
    const fallback = buildGenreNames(null);
    expect(resolveTmdbGenres([878, 10749, 424242], fallback)).toEqual(["Sci-Fi", "Romance"]);
    expect(normalizeTmdb(tmdbDark)[2].genres).toEqual(["Sci-Fi", "Mystery"]); // default = fallback
    expect(buildGenreNames({ genres: "broken" }).get(18)).toBe("Drama");
  });
});

describe("TVMaze mapping", () => {
  it("maps a live TVMaze search hit and strips HTML from the summary", () => {
    const [severance] = normalizeTVMaze(tvmazeSeverance);
    expect(severance).toMatchObject({
      externalSource: "tvmaze",
      externalId: "44933",
      title: "Severance",
      kind: "tv",
      year: 2022,
      posterUrl: "https://static.tvmaze.com/uploads/images/original_untouched/548/1371406.jpg",
      genres: ["Drama", "Sci-Fi", "Mystery"],
    });
    expect(severance.summary.startsWith("Mark Scout leads a team at Lumon Industries")).toBe(true);
    expect(severance.summary).not.toMatch(/<\/?p>/);
  });

  it("strips inline tags and decodes entities", () => {
    const winds = normalizeTVMaze(tvmazeDark).find((r) => r.title === "Dark Winds");
    expect(winds?.summary).toContain("Based on the iconic Leaphorn & Chee book series");
    expect(winds?.summary).not.toMatch(/<|&amp;/);
    expect(stripHtml("<p>A <b>bold</b>&nbsp;move &#8212; done.</p><p>Next</p>")).toBe(
      "A bold move — done. Next",
    );
  });

  it("maps TVMaze's Science-Fiction genre onto the Sci-Fi preset and keeps other genres", () => {
    const base = tvmazeSeverance[0].show;
    const result = mapTVMazeShow({ show: { ...base, genres: ["Drama", "Science-Fiction", "Thriller"] } });
    expect(result?.genres).toEqual(["Drama", "Sci-Fi", "Thriller"]);
    expect(result?.genres).not.toContain("Science-Fiction");
    // Mapped name can't duplicate an existing Sci-Fi entry.
    expect(mapTVMazeShow({ show: { ...base, genres: ["Sci-Fi", "Science-Fiction"] } })?.genres).toEqual(["Sci-Fi"]);
  });

  it("handles a null summary and empty genres", () => {
    const riviere = normalizeTVMaze(tvmazeSeverance).find((r) => r.externalId === "70294");
    expect(riviere?.summary).toBe("");
    expect(riviere?.genres).toEqual([]);
    expect(riviere?.title).toBe("La Rivière Espérance");
  });

  it("falls back from original to medium image, then to null", () => {
    const base = tvmazeSeverance[0].show;
    expect(mapTVMazeShow({ show: { ...base, image: { medium: "https://m.jpg", original: null } } })?.posterUrl).toBe(
      "https://m.jpg",
    );
    expect(mapTVMazeShow({ show: { ...base, image: null } })?.posterUrl).toBeNull();
  });

  it("drops shows with no name and uses null for a missing premiere date", () => {
    expect(mapTVMazeShow({ show: { id: 1, name: "  " } })).toBeNull();
    expect(mapTVMazeShow({ show: { id: 2, name: "Pilot only", premiered: null } })?.year).toBeNull();
    expect(normalizeTVMaze({ not: "an array" })).toEqual([]);
  });
});

describe("dedupe", () => {
  it("collapses the same externalSource + externalId to one", () => {
    const tv = normalizeTVMaze(tvmazeSeverance);
    const out = dedupeResults([...tv, tv[0], { ...tv[1] }]);
    expect(out.map((r) => r.externalId)).toEqual(["44933", "85532", "70294"]);
  });

  it("never hides distinct ids from the same source, even with the same title+year+kind", () => {
    // Live TVMaze data: US and UK versions of "The Real Dirty Dancing", both 2022.
    const real = normalizeTVMaze(tvmazeDirtyDancing).filter((r) => r.title === "The Real Dirty Dancing");
    expect(real.map((r) => [r.externalId, r.year])).toEqual([
      ["60052", 2022],
      ["60298", 2022],
    ]);
    expect(dedupeResults(real)).toHaveLength(2);
  });

  it("never merges across kinds, even with the same title and year", () => {
    const movie = result({ externalSource: "tmdb", externalId: "111", title: "Shōgun", year: 2024, kind: "movie" });
    const show = result({
      externalSource: "tvmaze",
      externalId: "37336",
      title: "Shogun",
      year: 2024,
      kind: "tv",
      posterUrl: "https://static.tvmaze.com/x.jpg",
      summary: "Feudal Japan.",
    });
    expect(dedupeResults([movie, show])).toEqual([movie, show]);
  });

  it("keeps the richer record for the same title+year+kind from different sources (rule for future sources)", () => {
    // Unreachable via mergeResults today (TMDB is always movie, TVMaze always tv),
    // so this exercises dedupeResults directly with a same-kind pair.
    const thin = result({ externalSource: "tmdb", externalId: "1", title: "Pilot", year: 2020, kind: "tv" });
    const rich = { ...thin, externalSource: "tvmaze" as const, externalId: "2", posterUrl: "https://p.jpg", summary: "S" };
    expect(dedupeResults([thin, rich])).toEqual([rich]);
  });

  it("does not merge same title with a different year", () => {
    const dm = normalizeTVMaze(tvmazeDark).filter((r) => r.title === "Dark Matter");
    expect(dedupeResults(dm)).toHaveLength(2); // 2024 and 2015 are different shows
  });
});

describe("ranking", () => {
  it("puts the exact title match first, then starts-with, then the rest, keeping API order", () => {
    const merged = mergeResults("dark", normalizeTmdb(tmdbDark), normalizeTVMaze(tvmazeDark));
    expect(merged.map((r) => `${r.title} (${r.externalSource})`)).toEqual([
      "Dark (tvmaze)",
      "Dark Waters (tmdb)",
      "Dark Matter (tvmaze)",
      "Dark City (tmdb)",
      "Dark Winds (tvmaze)",
      "Darkest Hour (tmdb)",
      "Dark Matter (tvmaze)",
      "Dark Angel (tvmaze)",
      "The Dark Knight (tmdb)",
    ]);
  });

  it("matches case- and accent-insensitively", () => {
    expect(matchTier("Shōgun", "SHOGUN")).toBe(0);
    expect(matchTier("Amélie", "ame")).toBe(1);
    expect(matchTier("The Bear", "bear")).toBe(2);
    const ranked = rankResults(
      [result({ externalId: "1", title: "Shogun Assassin" }), result({ externalId: "2", title: "Shōgun" })],
      "shogun",
    );
    expect(ranked.map((r) => r.externalId)).toEqual(["2", "1"]);
  });

  it("interleaves the two sources preserving each one's order", () => {
    expect(interleave(["m1", "m2", "m3"], ["t1"])).toEqual(["m1", "t1", "m2", "m3"]);
  });

  it(`caps the merged list at ${MAX_RESULTS}`, () => {
    const many = (src: "tmdb" | "tvmaze", n: number) =>
      Array.from({ length: n }, (_, i) =>
        result({
          externalSource: src,
          externalId: `${src}${i}`,
          title: `Title ${src} ${i}`,
          kind: src === "tmdb" ? "movie" : "tv",
        }),
      );
    expect(mergeResults("title", many("tmdb", 12), many("tvmaze", 12))).toHaveLength(12);
  });
});

describe("same title as a movie and a TV series (Dirty Dancing)", () => {
  const movies = normalizeTmdb(tmdbDirtyDancing, liveGenres);
  const shows = normalizeTVMaze(tvmazeDirtyDancing);
  const merged = mergeResults("Dirty Dancing", movies, shows);
  const label = (r: SearchResult) => `${r.title} | ${r.kind} | ${r.year} | ${r.externalSource}`;

  it("keeps both the 1987 TMDB movie and the 1988 TVMaze series, kinds unchanged", () => {
    expect(merged.slice(0, 2).map(label)).toEqual([
      "Dirty Dancing | movie | 1987 | tmdb",
      "Dirty Dancing | tv | 1988 | tvmaze",
    ]);
    expect(merged[0]).toMatchObject({ externalId: "88", genres: ["Drama", "Music", "Romance"] });
    // The TV record is sparse (no summary, no genres) and still survives.
    expect(merged[1]).toMatchObject({ externalId: "58632", summary: "", genres: [] });
    expect(merged.filter((r) => r.title === "Dirty Dancing")).toHaveLength(2);
  });

  it("ranks both exact matches together at the top, before partial matches", () => {
    expect(merged.map(label)).toEqual([
      "Dirty Dancing | movie | 1987 | tmdb",
      "Dirty Dancing | tv | 1988 | tvmaze",
      "Dirty Dancing: Havana Nights | movie | 2004 | tmdb",
      "Dirty Dancing: The Time of Your Life | tv | 2007 | tvmaze",
      "The Real Dirty Dancing | tv | 2022 | tvmaze",
      "The Real Dirty Dancing | tv | 2022 | tvmaze",
    ]);
  });

  it("still keeps both when they share a year (never dedupes across kinds)", () => {
    const sameYearShow = { ...shows[0], year: 1987 };
    const out = mergeResults("dirty dancing", movies, [sameYearShow]);
    expect(out.filter((r) => r.title === "Dirty Dancing").map((r) => r.kind)).toEqual(["movie", "tv"]);
  });

  it("takes kind from the source, never from the record or the title", () => {
    // A TVMaze TV movie / film adaptation stays "tv".
    const tvMovie = normalizeTVMaze([
      { show: { ...tvmazeDirtyDancing[0].show, id: 99999, type: "TV Movie", premiered: "2017-05-24" } },
    ]);
    expect(tvMovie[0].kind).toBe("tv");
    // TMDB's "TV Movie" genre doesn't change kind either: a TMDB result is a movie.
    expect(mapTmdbMovie({ id: 5, title: "Made for TV", genre_ids: [10770] }, liveGenres)).toMatchObject({
      kind: "movie",
      genres: ["TV Movie"],
    });
    // A mislabelled record is corrected to its source's kind before merging.
    const mislabelled = { ...movies[0], kind: "tv" as const };
    expect(mergeResults("dirty dancing", [mislabelled], [])[0].kind).toBe("movie");
    expect(merged.every((r) => r.kind === (r.externalSource === "tmdb" ? "movie" : "tv"))).toBe(true);
  });

  it("supports the All / Movies / TV filter without reordering", () => {
    expect(countByKind(merged)).toEqual({ all: 6, movie: 2, tv: 4 });
    expect(filterResultsByKind(merged, "movie").map((r) => r.year)).toEqual([1987, 2004]);
    expect(filterResultsByKind(merged, "tv")[0]).toMatchObject({ title: "Dirty Dancing", year: 1988 });
    expect(filterResultsByKind(merged, "all")).toEqual(merged);
  });

  it("flags titles that appear as both kinds so the UI can point it out", () => {
    expect([...titlesInBothKinds(merged)].sort()).toEqual(["tmdb:88", "tvmaze:58632"]);
  });
});

describe("per-source outcomes, partial failure and not-configured", () => {
  const tvOk: SourceOutcome = { ok: true, results: normalizeTVMaze(tvmazeSeverance) };
  const moviesOk: SourceOutcome = { ok: true, results: normalizeTmdb(tmdbInception, liveGenres) };
  const failed: SourceOutcome = { ok: false, reason: "failed", error: "The operation was aborted due to timeout" };
  const notConfigured: SourceOutcome = { ok: false, reason: "not-configured", error: "no key" };

  it("reports ok-with-N for both sources and no partial flag when both succeed", () => {
    const res = combineOutcomes("inception", moviesOk, tvOk);
    if (res.status !== 200) throw new Error("expected 200");
    expect(res.body.partial).toBe(false);
    expect(res.body.sources).toEqual({ tmdb: { status: "ok", count: 3 }, tvmaze: { status: "ok", count: 3 } });
    expect(sourceNotes(res.body.sources)).toEqual([]);
  });

  it("distinguishes a source that answered with zero results from one that failed", () => {
    const zero = combineOutcomes("severance", { ok: true, results: [] }, tvOk);
    const down = combineOutcomes("severance", failed, tvOk);
    if (zero.status !== 200 || down.status !== 200) throw new Error("expected 200");
    // Zero results: not partial, but visible.
    expect(zero.body.partial).toBe(false);
    expect(zero.body.failedSources).toEqual([]);
    expect(zero.body.sources.tmdb).toEqual({ status: "ok", count: 0 });
    expect(sourceNotes(zero.body.sources)).toEqual(["TMDB found no movies for this search."]);
    // Failed: partial, named, with a reason.
    expect(down.body.partial).toBe(true);
    expect(down.body.failedSources).toEqual(["tmdb"]);
    expect(down.body.sources.tmdb).toEqual({
      status: "failed",
      message: "Movie results are unavailable right now (TMDB didn't respond).",
    });
    expect(down.body.results.map((r) => r.title)).toEqual(["Severance", "Aligned Reverence", "La Rivière Espérance"]);
  });

  it("returns TV results with partial: true and a shown reason when TMDB isn't configured", () => {
    const res = combineOutcomes("severance", notConfigured, tvOk);
    expect(res.status).toBe(200);
    if (res.status !== 200) throw new Error("expected 200");
    expect(res.body.partial).toBe(true);
    expect(res.body.failedSources).toEqual(["tmdb"]);
    expect(res.body.sources.tmdb).toEqual({ status: "not-configured", message: "Movie search isn't configured yet." });
    expect(sourceNotes(res.body.sources)).toEqual(["Movie search isn't configured yet."]);
    expect(res.body.results.every((r) => r.externalSource === "tvmaze")).toBe(true);
  });

  it("works the other way round (TVMaze down, or TVMaze with zero)", () => {
    const res = combineOutcomes("inception", moviesOk, failed);
    if (res.status !== 200) throw new Error("expected 200");
    expect(res.body.failedSources).toEqual(["tvmaze"]);
    expect(res.body.results.every((r) => r.externalSource === "tmdb")).toBe(true);
    const zero = combineOutcomes("inception", moviesOk, { ok: true, results: [] });
    if (zero.status !== 200) throw new Error("expected 200");
    expect(sourceNotes(zero.body.sources)).toEqual(["TVMaze found no TV shows for this search."]);
  });

  it("returns a clean 502 with per-source reasons when neither source can be searched", () => {
    const res = combineOutcomes("dark", notConfigured, failed);
    expect(res.status).toBe(502);
    expect(res.body).toMatchObject({
      failedSources: ["tmdb", "tvmaze"],
      sources: { tmdb: { status: "not-configured" }, tvmaze: { status: "failed" } },
    });
    expect("error" in res.body && res.body.error).toMatch(/unavailable/);
  });
});

describe("query validation", () => {
  it("rejects missing, blank and 1-character queries", () => {
    expect(validateQuery(null).ok).toBe(false);
    expect(validateQuery("   ").ok).toBe(false);
    expect(validateQuery("a").ok).toBe(false);
    expect(validateQuery("x".repeat(101)).ok).toBe(false);
  });

  it("accepts and tidies a 2+ character query", () => {
    expect(validateQuery("  the   bear ")).toEqual({ ok: true, query: "the bear" });
  });
});

describe("seasons pre-fill", () => {
  const embedded = severanceEmbed._embedded;

  it("maps live TVMaze seasons, with an unannounced episode count becoming null", () => {
    expect(mapSeasons(embedded.seasons, embedded.episodes)).toEqual([
      { seasonNumber: 1, episodesTotal: 9, episodesWatched: 0, watched: false, verdict: null, note: "" },
      { seasonNumber: 2, episodesTotal: 10, episodesWatched: 0, watched: false, verdict: null, note: "" },
      { seasonNumber: 3, episodesTotal: null, episodesWatched: 0, watched: false, verdict: null, note: "" },
    ]);
  });

  it("counts listed episodes when episodeOrder is missing, ignoring numberless specials", () => {
    const seasons = [{ number: 1, episodeOrder: null }];
    const episodes = [
      { season: 1, number: 1 },
      { season: 1, number: 2 },
      { season: 1, number: null, type: "significant_special" },
    ];
    expect(mapSeasons(seasons, episodes)[0].episodesTotal).toBe(2);
  });

  it("sorts by season number and skips season 0 / malformed entries", () => {
    const out = mapSeasons([{ number: 2, episodeOrder: 6 }, { number: 0 }, { foo: 1 }, { number: 1, episodeOrder: 8 }], []);
    expect(out.map((s) => [s.seasonNumber, s.episodesTotal])).toEqual([
      [1, 8],
      [2, 6],
    ]);
  });

  it("returns an empty list for a show with no season data", () => {
    expect(mapSeasons([], [])).toEqual([]);
    expect(mapSeasons(undefined, undefined)).toEqual([]);
  });
});

describe("prominence ordering within exact title matches", () => {
  const names = buildGenreNames(tmdbGenreList);
  const label = (r: SearchResult) => `${r.title} | ${r.kind} | ${r.year} | ${r.externalSource}`;

  it("maps each source's signal onto a comparable 0-100 scale", () => {
    expect(tvmazeProminence(100)).toBe(100);
    expect(tvmazeProminence(20)).toBe(20);
    expect(tvmazeProminence(250)).toBe(100); // clamped
    expect(tmdbProminence(0)).toBe(0);
    expect(tmdbProminence(10)).toBeCloseTo(20, 0); // TMDB ~10 lines up with TVMaze ~20
    expect(tmdbProminence(5000)).toBe(100);
    expect(tmdbProminence(6.8)!).toBeLessThan(tmdbProminence(20.4)!);
    for (const bad of [null, undefined, Number.NaN, -3]) expect(tmdbProminence(bad)).toBeNull();
    for (const bad of [null, undefined, Number.NaN]) expect(tvmazeProminence(bad)).toBeNull();
  });

  it("carries the recorded signals through normalization", () => {
    expect(normalizeTVMaze(tvmazeSeverance)[0].prominence).toBe(100);
    expect(normalizeTmdb(tmdbSeverance, names)[0].prominence).toBeGreaterThan(0);
    expect(normalizeTmdb(tmdbSeverance, names)[0].prominence).toBeLessThan(50);
  });

  it("Severance: the 2022 series outranks the obscure 2006 movie, which stays present as a movie", () => {
    const merged = mergeResults(
      "severance",
      normalizeTmdb(tmdbSeverance, names),
      normalizeTVMaze(tvmazeSeverance),
    );
    expect(merged.slice(0, 2).map(label)).toEqual([
      "Severance | tv | 2022 | tvmaze",
      "Severance | movie | 2006 | tmdb",
    ]);
  });

  it("The Bear: the 2022 series outranks the 1988 movie, which stays present as a movie", () => {
    const merged = mergeResults(
      "the bear",
      normalizeTmdb(tmdbTheBear, names),
      normalizeTVMaze(tvmazeTheBear),
    );
    expect(merged.slice(0, 2).map(label)).toEqual([
      "The Bear | tv | 2022 | tvmaze",
      "The Bear | movie | 1988 | tmdb",
    ]);
    // The starts-with match "I Kill The Bear" does not start with the query, so it sits below both.
    expect(merged.map((r) => r.title).slice(2)).toEqual(["I Kill The Bear"]);
  });

  it("Dirty Dancing: the famous 1987 movie still leads the obscure 1988 series", () => {
    const merged = mergeResults(
      "dirty dancing",
      normalizeTmdb(tmdbDirtyDancing, names),
      normalizeTVMaze(tvmazeDirtyDancing),
    );
    expect(merged.slice(0, 2).map(label)).toEqual([
      "Dirty Dancing | movie | 1987 | tmdb",
      "Dirty Dancing | tv | 1988 | tvmaze",
    ]);
  });

  it("falls back to the stable movie-first order when any exact match lacks a signal", () => {
    const movie = result({ externalSource: "tmdb", externalId: "m", title: "Severance", kind: "movie", year: 2006, prominence: null });
    const show = result({ externalSource: "tvmaze", externalId: "s", title: "Severance", kind: "tv", year: 2022, prominence: 100 });
    expect(mergeResults("severance", [movie], [show]).map((r) => r.kind)).toEqual(["movie", "tv"]);
    // Raw upstream data with no popularity / weight behaves the same way.
    const bareMovie = normalizeTmdb({ results: [{ id: 1, title: "Severance", release_date: "2006-01-01" }] }, names);
    const bareShow = normalizeTVMaze([{ show: { id: 2, name: "Severance", premiered: "2022-02-18" } }]);
    expect(bareMovie[0].prominence).toBeNull();
    expect(bareShow[0].prominence).toBeNull();
    expect(mergeResults("severance", bareMovie, bareShow).map((r) => r.kind)).toEqual(["movie", "tv"]);
  });

  it("never lifts a prominent partial match above an exact match, and keeps kinds untouched", () => {
    const exactMovie = result({ externalSource: "tmdb", externalId: "m", title: "The Bear", kind: "movie", year: 1988, prominence: 12 });
    const famousPartial = result({ externalSource: "tvmaze", externalId: "p", title: "The Bear Necessities", kind: "tv", year: 2020, prominence: 100 });
    const ranked = rankResults([famousPartial, exactMovie], "the bear");
    expect(ranked.map((r) => r.externalId)).toEqual(["m", "p"]); // exact first, starts-with second
    expect(ranked.map((r) => r.kind)).toEqual(["movie", "tv"]);
  });

  it("keeps ranking order when the kind filters are applied (filters only filter)", () => {
    const merged = mergeResults("the bear", normalizeTmdb(tmdbTheBear, names), normalizeTVMaze(tvmazeTheBear));
    expect(filterResultsByKind(merged, "tv").map((r) => r.externalId)).toEqual(["54198", "87455"]);
    expect(filterResultsByKind(merged, "movie").map(label)).toEqual(["The Bear | movie | 1988 | tmdb"]);
    expect(filterResultsByKind(merged, "all")).toEqual(merged);
  });
});

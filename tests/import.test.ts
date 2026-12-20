import { describe, expect, it } from "vitest";
import {
  importEntryToNew,
  MAX_IMPORT_ENTRIES,
  manualKey,
  parseImportText,
  planImport,
  summaryText,
  validateImportEntry,
} from "@/lib/import";

const movie = {
  title: "Inception",
  kind: "movie",
  year: 2010,
  status: "watched",
  verdict: "favorite",
  rating: 5,
  genres: ["Sci-Fi", "Action"],
  notes: "Dreams.",
  dateWatched: "2024-03-02",
  nextUp: false,
  posterUrl: "https://image.tmdb.org/t/p/w500/ljsZTbVsrQSqZgWeep2B1QiDKuh.jpg",
  externalSource: "tmdb",
  externalId: 27205,
};

const show = {
  title: "Severance",
  kind: "tv",
  year: 2022,
  status: "watching",
  externalSource: "tvmaze",
  externalId: "44933",
  seasons: [
    { seasonNumber: 2, episodesTotal: 10, episodesWatched: 4, watched: false, verdict: "liked", note: "Slow burn" },
    { seasonNumber: 1, episodesTotal: 9, episodesWatched: 9, watched: true },
  ],
};

describe("validateImportEntry", () => {
  it("accepts a full movie entry and normalizes it (numeric external id becomes text)", () => {
    const result = validateImportEntry(movie);
    expect(result).toEqual({
      ok: true,
      entry: {
        title: "Inception",
        kind: "movie",
        year: 2010,
        status: "watched",
        verdict: "favorite",
        rating: 5,
        genres: ["Sci-Fi", "Action"],
        notes: "Dreams.",
        dateWatched: "2024-03-02",
        nextUp: false,
        posterUrl: movie.posterUrl,
        externalSource: "tmdb",
        externalId: "27205",
        seasons: [],
      },
    });
  });

  it("accepts a minimal manual entry with defaults", () => {
    const result = validateImportEntry({ title: "  Home Movie  ", kind: "movie", status: "want-to-watch" });
    expect(result).toMatchObject({
      ok: true,
      entry: { title: "Home Movie", externalSource: "manual", externalId: null, year: null, genres: [], seasons: [], nextUp: false, verdict: null, rating: null },
    });
  });

  it("accepts a TV entry with seasons, sorted by season number, with defaults filled in", () => {
    const result = validateImportEntry(show);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.entry.seasons.map((s) => s.seasonNumber)).toEqual([1, 2]);
    expect(result.entry.seasons[0]).toEqual({ seasonNumber: 1, episodesTotal: 9, episodesWatched: 9, watched: true, verdict: null, note: null });
  });

  it.each([
    ["not an object", "hello", /not an object/],
    ["missing title", { kind: "movie", status: "watched" }, /missing title/],
    ["blank title", { title: "  ", kind: "movie", status: "watched" }, /missing title/],
    ["bad kind", { title: "X", kind: "film", status: "watched" }, /kind/],
    ["missing status", { title: "X", kind: "movie" }, /status/],
    ["bad year", { title: "X", kind: "movie", status: "watched", year: 20 }, /year/],
    ["bad verdict", { title: "X", kind: "movie", status: "watched", verdict: "meh" }, /verdict/],
    ["rating out of range", { title: "X", kind: "movie", status: "watched", rating: 6 }, /rating/],
    ["genres not a list", { title: "X", kind: "movie", status: "watched", genres: "Drama" }, /genres/],
    ["impossible date", { title: "X", kind: "movie", status: "watched", dateWatched: "2024-02-31" }, /dateWatched/],
    ["poster on an unknown host", { title: "X", kind: "movie", status: "watched", posterUrl: "https://evil.example/p.jpg" }, /posterUrl/],
    ["poster over http", { title: "X", kind: "movie", status: "watched", posterUrl: "http://image.tmdb.org/t/p/w500/a.jpg" }, /posterUrl/],
    ["API source without an id", { title: "X", kind: "movie", status: "watched", externalSource: "tmdb" }, /externalId/],
    ["TMDB title marked as TV", { title: "X", kind: "tv", status: "watched", externalSource: "tmdb", externalId: "1" }, /movies/],
    ["unknown source", { title: "X", kind: "movie", status: "watched", externalSource: "imdb" }, /externalSource/],
    ["duplicate season numbers", { title: "X", kind: "tv", status: "watched", seasons: [{ seasonNumber: 1 }, { seasonNumber: 1 }] }, /twice/],
    ["season missing its number", { title: "X", kind: "tv", status: "watched", seasons: [{ episodesTotal: 3 }] }, /seasonNumber/],
    ["more episodes watched than exist", { title: "X", kind: "tv", status: "watched", seasons: [{ seasonNumber: 1, episodesTotal: 3, episodesWatched: 5 }] }, /more than/],
  ])("rejects an invalid entry: %s", (_name, input, reason) => {
    const result = validateImportEntry(input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(reason);
  });

  it("ignores seasons on a movie and unknown extra fields", () => {
    const result = validateImportEntry({ ...movie, seasons: [{ seasonNumber: 1 }], mood: "happy" });
    expect(result).toMatchObject({ ok: true, entry: { seasons: [] } });
  });
});

describe("parseImportText", () => {
  it("accepts a JSON array", () => {
    expect(parseImportText(JSON.stringify([movie]))).toEqual({ ok: true, items: [movie] });
  });
  it("rejects invalid JSON, non-arrays, empty arrays and oversized lists with a friendly message", () => {
    expect(parseImportText("{oops")).toEqual({ ok: false, error: "That file isn't valid JSON." });
    expect(parseImportText('{"title":"X"}')).toMatchObject({ ok: false, error: expect.stringContaining("array") });
    expect(parseImportText("[]")).toMatchObject({ ok: false });
    const tooMany = JSON.stringify(Array.from({ length: MAX_IMPORT_ENTRIES + 1 }, () => ({})));
    expect(parseImportText(tooMany)).toMatchObject({ ok: false, error: expect.stringContaining("Too many") });
  });
});

describe("planImport", () => {
  const existing = [
    { externalSource: "tmdb" as const, externalId: "27205", title: "Inception", year: 2010, kind: "movie" as const },
    { externalSource: "manual" as const, externalId: null, title: "Grandpa's Tape", year: 1999, kind: "movie" as const },
  ];

  it("keeps valid new entries, counts invalid ones with their position, and skips duplicates", () => {
    const plan = planImport(
      [
        movie, // duplicate: same tmdb id as an existing title
        show, // new
        { title: "", kind: "movie", status: "watched" }, // invalid
        { title: "Grandpa's Tape", kind: "movie", year: 1999, status: "watched" }, // duplicate manual (title+year+kind)
        { title: "grandpa's tape", kind: "movie", year: 1999, status: "watched" }, // same, different case
        { title: "Grandpa's Tape", kind: "movie", year: 2001, status: "watched" }, // different year -> new
        { title: "Grandpa's Tape", kind: "tv", year: 1999, status: "watched" }, // different kind -> new
      ],
      existing,
    );
    expect(plan.entries.map((e) => `${e.title}|${e.kind}|${e.year}`)).toEqual([
      "Severance|tv|2022",
      "Grandpa's Tape|movie|2001",
      "Grandpa's Tape|tv|1999",
    ]);
    expect(plan.duplicates).toBe(3); // the existing TMDB title + two manual repeats
    expect(plan.invalid).toEqual([{ position: 3, reason: "missing title" }]);
  });

  it("skips repeats within the file itself (same external id, or same manual title+year+kind)", () => {
    const plan = planImport([show, { ...show }, { title: "Zed", kind: "movie", status: "watched" }, { title: "Zed", kind: "movie", status: "want-to-watch" }], []);
    expect(plan.entries).toHaveLength(2);
    expect(plan.duplicates).toBe(2);
  });

  it("builds a stable manual key", () => {
    expect(manualKey({ title: " Zed ", year: null, kind: "movie" })).toBe("manual|zed||movie");
  });
});

describe("importEntryToNew and summaryText", () => {
  it("applies the add-form rules: kind from source, Want to Watch has no date, TV gets its seasons", () => {
    const wanted = validateImportEntry({ ...movie, status: "want-to-watch", dateWatched: "2024-03-02", nextUp: true });
    if (!wanted.ok) throw new Error("expected valid");
    const built = importEntryToNew(wanted.entry);
    expect(built.title).toMatchObject({ dateWatched: null, nextUp: true, kind: "movie", externalSource: "tmdb", externalId: "27205", posterSource: "TMDB" });
    expect(built.title).not.toHaveProperty("createdAt");
    expect(built.seasons).toEqual([]);

    const tv = validateImportEntry(show);
    if (!tv.ok) throw new Error("expected valid");
    const builtTv = importEntryToNew(tv.entry);
    expect(builtTv.seasons).toHaveLength(2);
    expect(builtTv.seasons[1]).toEqual({ seasonNumber: 2, episodesTotal: 10, episodesWatched: 4, watched: false, verdict: "liked", note: "Slow burn" });
  });

  it('reports "Imported N, skipped M"', () => {
    expect(summaryText({ imported: 3, skipped: 3, invalid: 1, duplicates: 2, failed: 0 })).toBe(
      "Imported 3, skipped 3 (1 invalid, 2 already in your library).",
    );
    expect(summaryText({ imported: 5, skipped: 0, invalid: 0, duplicates: 0, failed: 0 })).toBe("Imported 5, skipped 0.");
    expect(summaryText({ imported: 1, skipped: 0, invalid: 0, duplicates: 0, failed: 2 })).toContain("2 couldn't be saved");
  });
});

import { describe, expect, it } from "vitest";
import {
  applyMatch,
  buildFinalPlan,
  candidatesForTitle,
  classifyMatch,
  enrichedSummaryText,
  needsMatching,
  resolveEntries,
  seasonsForMatch,
  type EnrichDeps,
  type SearchOutcome,
} from "@/lib/enrich";
import type { ImportEntry } from "@/lib/import";
import type { SearchResult, SeasonDraft } from "@/lib/search";

const entry = (over: Partial<ImportEntry> = {}): ImportEntry => ({
  title: "Severance",
  kind: "tv",
  year: null,
  status: "watching",
  verdict: "favorite",
  rating: 5,
  genres: [],
  notes: "my notes",
  dateWatched: "2026-01-02",
  nextUp: true,
  posterUrl: null,
  externalSource: "manual",
  externalId: null,
  seasons: [],
  ...over,
});

const result = (over: Partial<SearchResult> = {}): SearchResult => ({
  externalSource: "tvmaze",
  externalId: "1",
  title: "Severance",
  kind: "tv",
  year: 2022,
  posterUrl: "https://img/1.jpg",
  genres: ["Sci-Fi"],
  summary: "Office thriller",
  ...over,
});

const drafts = (...totals: (number | null)[]): SeasonDraft[] =>
  totals.map((t, i) => ({ seasonNumber: i + 1, episodesTotal: t, episodesWatched: 0, watched: false, verdict: null, note: "" }));

const body = (results: SearchResult[]): SearchOutcome => ({
  ok: true,
  body: {
    query: "q",
    results,
    partial: false,
    failedSources: [],
    sources: { tmdb: { status: "ok", count: 0 }, tvmaze: { status: "ok", count: results.length } },
  } as never,
});

const deps = (results: Record<string, SearchResult[]>, seasonDrafts: SeasonDraft[] | null = drafts(10, 10)): EnrichDeps & { searches: string[] } => {
  const searches: string[] = [];
  return {
    searches,
    search: async (q) => {
      searches.push(q);
      return body(results[q] ?? []);
    },
    seasons: async () => seasonDrafts,
    sleep: async () => {},
  };
};

describe("matching rule", () => {
  it("auto-accepts an exact title, same kind, top result (case/accent-insensitive)", () => {
    expect(classifyMatch(entry({ title: "SÉVERANCE" }), [result()]).type).toBe("auto");
  });

  it("same title but other kind → review", () => {
    const movie = result({ kind: "movie", externalSource: "tmdb", title: "Dirty Dancing", year: 1987 });
    const d = classifyMatch(entry({ title: "Dirty Dancing", kind: "tv" }), [movie]);
    expect(d.type).toBe("review");
  });

  it("year mismatch → review; year match → auto; no year in entry → auto", () => {
    expect(classifyMatch(entry({ year: 2019 }), [result()]).type).toBe("review");
    expect(classifyMatch(entry({ year: 2022 }), [result()]).type).toBe("auto");
    expect(classifyMatch(entry({ year: null }), [result()]).type).toBe("auto");
  });

  it("only the TOP result counts: exact title in second place is review", () => {
    const d = classifyMatch(entry(), [result({ title: "Severance: Making Of", externalId: "2" }), result()]);
    expect(d.type).toBe("review");
  });

  it("review lists at most 4 candidates; no results → none", () => {
    const many = Array.from({ length: 8 }, (_, i) => result({ externalId: String(i), title: `X${i}` }));
    const d = classifyMatch(entry(), many);
    expect(d.type === "review" && d.candidates).toHaveLength(4);
    expect(classifyMatch(entry(), []).type).toBe("none");
  });

  it("single-title search only offers the title's own kind", () => {
    const movie = result({ kind: "movie", externalSource: "tmdb", externalId: "9" });
    const { candidates, autoIndex } = candidatesForTitle({ title: "Severance", kind: "tv", year: null }, [movie, result()]);
    expect(candidates.map((c) => c.kind)).toEqual(["tv"]);
    expect(autoIndex).toBe(0);
    expect(candidatesForTitle({ title: "Severance", kind: "tv", year: null }, [movie]).candidates).toEqual([]);
  });
});

describe("applying a match", () => {
  it("fills poster/year/genres/summary/source but keeps everything the file said", () => {
    const out = applyMatch(entry(), result(), []);
    expect(out).toMatchObject({
      posterUrl: "https://img/1.jpg",
      year: 2022,
      genres: ["Sci-Fi"],
      summary: "Office thriller",
      externalSource: "tvmaze",
      externalId: "1",
      status: "watching",
      verdict: "favorite",
      rating: 5,
      notes: "my notes",
      dateWatched: "2026-01-02",
      nextUp: true,
      title: "Severance",
    });
  });

  it("keeps the file's own genres, year and seasons when it had them", () => {
    const own = [{ seasonNumber: 1, episodesTotal: 9, episodesWatched: 9, watched: true, verdict: null, note: null }];
    const out = applyMatch(entry({ genres: ["Drama"], year: 2021, seasons: own }), result(), seasonsForMatch("watched", drafts(10)));
    expect(out.genres).toEqual(["Drama"]);
    expect(out.seasons).toEqual(own);
  });

  it("watched series → every season watched, episodes = total where known", () => {
    expect(seasonsForMatch("watched", drafts(10, null))).toMatchObject([
      { watched: true, episodesWatched: 10, episodesTotal: 10 },
      { watched: true, episodesWatched: 0, episodesTotal: null },
    ]);
  });

  it("watching / want-to-watch start at 0", () => {
    for (const status of ["watching", "want-to-watch"] as const) {
      expect(seasonsForMatch(status, drafts(10)).every((s) => !s.watched && s.episodesWatched === 0)).toBe(true);
    }
  });

  it("movies get no seasons", () => {
    const m = applyMatch(entry({ kind: "movie" }), result({ kind: "movie", externalSource: "tmdb" }), seasonsForMatch("watched", drafts(3)));
    expect(m.seasons).toEqual([]);
  });
});

describe("resolveEntries", () => {
  it("matches exact titles, sends others to review, leaves unknown manual, skips complete entries", async () => {
    const d = deps({
      Severance: [result()],
      Dune: [result({ title: "Dune: Part Two", kind: "movie", externalSource: "tmdb", externalId: "5" })],
      Nothing: [],
    });
    const done = entry({ title: "Done", externalSource: "tvmaze", externalId: "7", posterUrl: "https://x/y.jpg" });
    const out = await resolveEntries([entry(), entry({ title: "Dune", kind: "movie" }), entry({ title: "Nothing" }), done], d, { delayMs: 0 });
    if (out.cancelled) throw new Error("not cancelled");
    expect(out.resolutions.map((r) => r.status)).toEqual(["matched", "review", "manual", "unchanged"]);
    expect(d.searches).toEqual(["Severance", "Dune", "Nothing"]);
    expect(needsMatching(done)).toBe(false);
  });

  it("a matched watched series gets seasons from the seasons route", async () => {
    const out = await resolveEntries([entry({ status: "watched" })], deps({ Severance: [result()] }, drafts(9, 10)), { delayMs: 0 });
    if (out.cancelled) throw new Error("x");
    const r = out.resolutions[0];
    expect(r.status === "matched" && r.seasons.map((s) => s.episodesWatched)).toEqual([9, 10]);
  });

  it("seasons failure still matches but adds a note", async () => {
    const out = await resolveEntries([entry()], deps({ Severance: [result()] }, null), { delayMs: 0 });
    if (out.cancelled) throw new Error("x");
    const r = out.resolutions[0];
    expect(r.status).toBe("matched");
    expect(r.status === "matched" && r.note).toMatch(/Seasons couldn.t be loaded/);
  });

  it("a failed or throwing search leaves only that entry manual", async () => {
    const d = deps({ Bravo: [result({ title: "Bravo" })] });
    d.search = async (q) => {
      if (q === "Alpha") throw new Error("boom");
      if (q === "Charlie") return { ok: false, error: "Search unavailable" };
      return body([result({ title: "Bravo" })]);
    };
    const out = await resolveEntries([entry({ title: "Alpha" }), entry({ title: "Bravo" }), entry({ title: "Charlie" })], d, { delayMs: 0 });
    if (out.cancelled) throw new Error("x");
    expect(out.resolutions.map((r) => r.status)).toEqual(["manual", "matched", "manual"]);
  });

  it("reports progress and can be cancelled before finishing", async () => {
    const controller = new AbortController();
    const seen: number[] = [];
    const out = await resolveEntries([entry({ title: "Alpha" }), entry({ title: "Bravo" }), entry({ title: "Charlie" })], deps({}), {
      delayMs: 0,
      signal: controller.signal,
      onProgress: (done) => {
        seen.push(done);
        if (done === 1) controller.abort();
      },
    });
    expect(out.cancelled).toBe(true);
    expect(seen).toEqual([1]);
  });
});

describe("buildFinalPlan", () => {
  it("skips a matched entry already in the library as a duplicate", () => {
    const entries = [entry(), entry({ title: "Other" })];
    const res = [
      { status: "matched" as const, result: result(), seasons: [] },
      { status: "manual" as const, note: "No match found." },
    ];
    const plan = buildFinalPlan(entries, res, {}, {}, new Set(["tvmaze:1"]));
    expect(plan.duplicates).toHaveLength(1);
    expect(plan.entries.map((p) => p.entry.title)).toEqual(["Other"]);
    expect(plan.matched).toBe(0);
    expect(plan.keptManual).toBe(1);
  });

  it("skips a second entry in the file that matches the same title", () => {
    const res = [
      { status: "matched" as const, result: result(), seasons: [] },
      { status: "matched" as const, result: result(), seasons: [] },
    ];
    const plan = buildFinalPlan([entry(), entry({ title: "severance" })], res, {}, {}, new Set());
    expect(plan.entries).toHaveLength(1);
    expect(plan.duplicates).toHaveLength(1);
  });

  it("review picks apply (with seasons); null keeps manual with a note", () => {
    const res = [
      { status: "review" as const, candidates: [result()] },
      { status: "review" as const, candidates: [result({ externalId: "2" })] },
    ];
    const plan = buildFinalPlan([entry(), entry({ title: "Other" })], res, { 0: result() }, { 0: seasonsForMatch("watching", drafts(8)) }, new Set());
    expect(plan.entries[0].matched).toBe(true);
    expect(plan.entries[0].entry.seasons).toHaveLength(1);
    expect(plan.entries[1]).toMatchObject({ matched: false, note: "You kept this one manual." });
    expect(plan.matched).toBe(1);
    expect(plan.keptManual).toBe(1);
  });

  it("counts matched titles that came back without a poster", () => {
    const res = [{ status: "matched" as const, result: result({ posterUrl: null }), seasons: [] }];
    expect(buildFinalPlan([entry()], res, {}, {}, new Set()).matchedWithoutPoster).toBe(1);
  });
});

describe("summary text", () => {
  it("uses the requested wording", () => {
    expect(
      enrichedSummaryText({ imported: 50, matched: 40, matchedWithoutPoster: 0, keptManual: 10, duplicates: 6, invalid: 2, failed: 0 }),
    ).toBe("Imported 50 (40 matched with posters, 10 kept manual, 6 skipped as duplicates, 2 invalid).");
  });
  it("mentions posterless matches and save failures", () => {
    const t = enrichedSummaryText({ imported: 3, matched: 2, matchedWithoutPoster: 1, keptManual: 1, duplicates: 0, invalid: 0, failed: 2 });
    expect(t).toContain("1 of them have no poster available");
    expect(t).toContain("2 couldn't be saved");
  });
});

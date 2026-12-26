import { afterEach, describe, expect, it, vi } from "vitest";
import gendarmeEn from "./fixtures/tmdb-search-gendarme-en.json";
import gendarmeFr from "./fixtures/tmdb-search-gendarme-fr.json";
import gendarmeDetail from "./fixtures/tmdb-movie-gendarme-en.json";
import parasiteEn from "./fixtures/tmdb-search-parasite-en.json";
import parasiteFr from "./fixtures/tmdb-search-parasite-fr.json";
import parasiteKo from "./fixtures/tmdb-search-parasite-ko.json";
import parasiteDetail from "./fixtures/tmdb-movie-parasite-en.json";
import sorpassoEn from "./fixtures/tmdb-search-sorpasso-en.json";
import sorpassoIt from "./fixtures/tmdb-search-sorpasso-it.json";
import sorpassoDetail from "./fixtures/tmdb-movie-sorpasso-en.json";
import inceptionLang from "./fixtures/tmdb-search-inception-lang.json";
import crashLanding from "./fixtures/tvmaze-search-crash-landing.json";
import lupin from "./fixtures/tvmaze-search-lupin.json";
import { searchTmdbMovies, tmdbSearchPath } from "@/lib/tmdb-search";
import { buildGenreNames, mapTmdbMovie, mergeResults, normalizeTVMaze, rankResults, type SearchResult } from "@/lib/search";
import {
  distinctOriginalTitle,
  filterByLanguage,
  isKDrama,
  languageCounts,
  languageTag,
  originalLine,
  resolveLanguage,
  storableLanguage,
  titleKey,
} from "@/lib/language";
import { classifyMatch, applyMatch } from "@/lib/enrich";
import { draftFromResult, buildLibraryEntry } from "@/lib/add-title";
import { importEntryToNew, validateImportEntry, type ImportEntry } from "@/lib/import";
import { rowToTitle, titleToInsertRow, type TitleRow } from "@/lib/db";
import { applyLibraryQuery } from "@/lib/library";
import { buildExportEntries } from "@/lib/export";
import type { Title } from "@/lib/types";

const genres = buildGenreNames(null);

/** A fake TMDB: answers by path and records every request. */
function fakeTmdb(table: Record<string, unknown>) {
  const calls: string[] = [];
  return {
    calls,
    getBody: async (path: string) => {
      calls.push(path);
      if (!(path in table)) throw new Error(`unexpected ${path}`);
      return table[path];
    },
  };
}

afterEach(() => {
  delete process.env.NEXT_PUBLIC_LANGUAGE_COLUMNS;
});

describe("TMDB search finds original titles", () => {
  it("French title: en-US has no exact match, fr-FR does; English display title kept, original recorded", async () => {
    const q = "Le Gendarme de Saint-Tropez";
    const t = fakeTmdb({
      [tmdbSearchPath(q)]: gendarmeEn,
      [tmdbSearchPath(q, "fr-FR")]: gendarmeFr,
      "/movie/900200001?language=en-US": gendarmeDetail,
    });
    const results = await searchTmdbMovies(q, genres, t.getBody);
    const hit = results.find((r) => r.externalId === "900200001");
    expect(hit).toMatchObject({
      title: "The Gendarme of St. Tropez",
      originalTitle: "Le Gendarme de Saint-Tropez",
      originalLanguage: "fr",
      kind: "movie",
    });
    expect(results.some((r) => r.externalId === "900200009")).toBe(true); // the en-US results are still there
    expect(t.calls).toEqual([tmdbSearchPath(q), tmdbSearchPath(q, "fr-FR"), "/movie/900200001?language=en-US"]);
    // Ranked first for the French query even though the display title is English.
    expect(rankResults(results, q)[0].externalId).toBe("900200001");
  });

  it("Korean (Hangul) title: tries fr-FR, then ko-KR, and stops before it-IT", async () => {
    const q = "기생충";
    const t = fakeTmdb({
      [tmdbSearchPath(q)]: parasiteEn,
      [tmdbSearchPath(q, "fr-FR")]: parasiteFr,
      [tmdbSearchPath(q, "ko-KR")]: parasiteKo,
      "/movie/900200002?language=en-US": parasiteDetail,
    });
    const results = await searchTmdbMovies(q, genres, t.getBody);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ title: "Parasite", originalTitle: "기생충", originalLanguage: "ko" });
    expect(t.calls.map((c) => /language=([\w-]+)/.exec(c)?.[1])).toEqual(["en-US", "fr-FR", "ko-KR", "en-US"]);
    expect(t.calls.some((c) => c.includes("it-IT"))).toBe(false);
  });

  it("Italian title: all three retries in order", async () => {
    const q = "Il sorpasso";
    const t = fakeTmdb({
      [tmdbSearchPath(q)]: sorpassoEn,
      [tmdbSearchPath(q, "fr-FR")]: sorpassoEn,
      [tmdbSearchPath(q, "ko-KR")]: sorpassoEn,
      [tmdbSearchPath(q, "it-IT")]: sorpassoIt,
      "/movie/900200003?language=en-US": sorpassoDetail,
    });
    const results = await searchTmdbMovies(q, genres, t.getBody);
    expect(results[0]).toMatchObject({ title: "The Easy Life", originalTitle: "Il sorpasso", originalLanguage: "it" });
    expect(t.calls.slice(0, 4).map((c) => /language=([\w-]+)/.exec(c)?.[1])).toEqual(["en-US", "fr-FR", "ko-KR", "it-IT"]);
  });

  it("an English title with an exact en-US match makes exactly one request and is unchanged", async () => {
    const q = "Inception";
    const t = fakeTmdb({ [tmdbSearchPath(q)]: inceptionLang });
    const results = await searchTmdbMovies(q, genres, t.getBody);
    expect(t.calls).toEqual([tmdbSearchPath(q)]);
    expect(results[0]).toMatchObject({ title: "Inception", originalTitle: null, originalLanguage: "en" });
  });

  it("a failing retry is ignored: the en-US results come back and the source is still ok", async () => {
    const q = "Le Gendarme de Saint-Tropez";
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const results = await searchTmdbMovies(q, genres, async (path) => {
      if (path === tmdbSearchPath(q)) return gendarmeEn;
      throw new Error("timeout");
    });
    expect(results.map((r) => r.externalId)).toEqual(["900200009"]);
    warn.mockRestore();
  });

  it("a failing en-US request still fails the source (honest outcome)", async () => {
    await expect(searchTmdbMovies("x y", genres, async () => { throw new Error("down"); })).rejects.toThrow("down");
  });

  it("falls back to the localized title if the English lookup fails", async () => {
    const q = "Le Gendarme de Saint-Tropez";
    const results = await searchTmdbMovies(q, genres, async (path) => {
      if (path === tmdbSearchPath(q)) return gendarmeEn;
      if (path === tmdbSearchPath(q, "fr-FR")) return gendarmeFr;
      throw new Error("detail down");
    });
    expect(results.find((r) => r.externalId === "900200001")?.title).toBe("Le Gendarme de Saint-Tropez");
  });
});

describe("TVMaze language and country", () => {
  it("a Korean series carries language ko and origin KR, and is a K-drama", () => {
    const [show] = normalizeTVMaze(crashLanding);
    expect(show).toMatchObject({ title: "Crash Landing on You", originalLanguage: "ko", originCountries: ["KR"], kind: "tv" });
    expect(isKDrama(show)).toBe(true);
  });
  it("a French web series with no country is French, not a K-drama", () => {
    const [show] = normalizeTVMaze(lupin);
    expect(show).toMatchObject({ originalLanguage: "fr", originCountries: [] });
    expect(isKDrama(show)).toBe(false);
  });
  it("K-drama needs TV: a Korean movie is not one; a Korean-language show with no country counts", () => {
    expect(isKDrama({ kind: "movie", originCountries: ["KR"], originalLanguage: "ko" })).toBe(false);
    expect(isKDrama({ kind: "tv", originalLanguage: "ko" })).toBe(true);
    expect(isKDrama({ kind: "tv", originalLanguage: "ko", originCountries: ["US"] })).toBe(false);
  });
});

describe("display helpers", () => {
  it("quiet original line and tag", () => {
    expect(originalLine({ title: "Parasite", originalTitle: "기생충", originalLanguage: "ko" })).toBe("Original: 기생충 · Korean");
    expect(originalLine({ title: "Inception", originalTitle: null, originalLanguage: "en" })).toBeNull();
    expect(originalLine({ title: "Lupin", originalTitle: null, originalLanguage: "fr" })).toBe("French");
    expect(languageTag("fr")).toBe("FR");
    expect(languageTag("ko")).toBe("KO");
    expect(languageTag("it")).toBe("IT");
    expect(languageTag("en")).toBeNull();
    expect(languageTag(undefined)).toBeNull();
  });
  it("original title only when meaningfully different (accents / case / punctuation ignored)", () => {
    expect(distinctOriginalTitle({ title: "Amélie", originalTitle: "AMELIE" })).toBeNull();
    expect(distinctOriginalTitle({ title: "Parasite", originalTitle: "기생충" })).toBe("기생충");
  });
});

describe("import / enrichment exact match through the original title", () => {
  const entry = (title: string, kind: "movie" | "tv" = "movie", year: number | null = null) => ({ title, kind, year, externalSource: "manual" as const, externalId: null });
  const french: SearchResult = {
    externalSource: "tmdb", externalId: "1", title: "The Gendarme of St. Tropez", originalTitle: "Les Gendarmes de Saint-Tropez",
    originalLanguage: "fr", kind: "movie", year: 1964, posterUrl: "https://image.tmdb.org/t/p/w500/x.jpg", genres: [], summary: "",
  };

  it("'Les Gendarmes de Saint Tropez' exact-matches via originalTitle (punctuation and accents ignored)", () => {
    expect(classifyMatch(entry("Les Gendarmes de Saint Tropez"), [french]).type).toBe("auto");
    expect(classifyMatch(entry("les gendarmes de saint-trópez"), [french]).type).toBe("auto");
  });
  it("a Hangul title matches its original title as-is", () => {
    const parasite: SearchResult = { ...french, externalId: "2", title: "Parasite", originalTitle: "기생충", originalLanguage: "ko", year: 2019 };
    expect(classifyMatch(entry("기생충", "movie", 2019), [parasite]).type).toBe("auto");
    expect(classifyMatch(entry("기생", "movie"), [parasite]).type).toBe("review");
  });
  it("the English title still matches, the rule is still top-result / same kind / same year", () => {
    expect(classifyMatch(entry("The Gendarme of St. Tropez"), [french]).type).toBe("auto");
    expect(classifyMatch(entry("Les Gendarmes de Saint Tropez", "tv"), [french]).type).toBe("review");
    expect(classifyMatch(entry("Les Gendarmes de Saint Tropez", "movie", 1999), [french]).type).toBe("review");
    expect(titleKey("기생충")).toBe("기생충");
  });
  it("a match records the language fields only when storing is enabled", () => {
    const base: ImportEntry = { ...entry("Les Gendarmes de Saint Tropez"), status: "watched", verdict: null, rating: null, genres: [], notes: null, dateWatched: null, nextUp: false, posterUrl: null, seasons: [] };
    expect(applyMatch(base, french, []).originalLanguage).toBeUndefined();
    process.env.NEXT_PUBLIC_LANGUAGE_COLUMNS = "1";
    expect(applyMatch(base, french, [])).toMatchObject({ originalTitle: "Les Gendarmes de Saint-Tropez", originalLanguage: "fr", originCountries: [] });
  });
});

describe("storing the language fields", () => {
  const result: SearchResult = {
    externalSource: "tvmaze", externalId: "7", title: "Crash Landing on You", kind: "tv", year: 2019, posterUrl: null, genres: [], summary: "",
    originalTitle: null, originalLanguage: "ko", originCountries: ["KR"],
  };
  it("off by default: nothing language-related reaches the draft, the title or the insert row", () => {
    expect(storableLanguage(result)).toEqual({});
    const { title } = buildLibraryEntry(draftFromResult(result), [], { id: "a", createdAt: "x" });
    expect(title.originalLanguage).toBeUndefined();
    const row = titleToInsertRow(title, "u1");
    expect(Object.keys(row).some((k) => k.startsWith("origin"))).toBe(false);
  });
  it("on: goes through the draft, the title and the insert row, and reads back from a row", () => {
    process.env.NEXT_PUBLIC_LANGUAGE_COLUMNS = "1";
    const { title } = buildLibraryEntry(draftFromResult(result), [], { id: "a", createdAt: "x" });
    expect(title).toMatchObject({ originalLanguage: "ko", originCountries: ["KR"], originalTitle: null });
    const row = titleToInsertRow(title, "u1");
    expect(row).toMatchObject({ original_language: "ko", origin_countries: ["KR"], original_title: null });
    const back = rowToTitle({ ...row, id: "a", created_at: "x" } as TitleRow);
    expect(back).toMatchObject({ originalLanguage: "ko", originCountries: ["KR"] });
  });
  it("a row from a database without the columns still reads fine", () => {
    const back = rowToTitle({ id: "a", user_id: "u", external_source: "manual", external_id: null, title: "T", kind: "movie", year: null, poster_url: null, poster_source: null, genres: [], summary: null, status: "watched", verdict: null, rating: null, notes: null, date_watched: null, next_up: false, created_at: "x" });
    expect(back.originalLanguage).toBeUndefined();
  });
  it("import files and exports carry the optional fields; bad values are dropped, not fatal", () => {
    const ok = validateImportEntry({ title: "T", kind: "movie", status: "watched", originalTitle: "기생충", originalLanguage: "KO", originCountries: ["kr", "xx1"] });
    expect(ok.ok && ok.entry).toMatchObject({ originalTitle: "기생충", originalLanguage: "ko", originCountries: ["KR"] });
    const plain = validateImportEntry({ title: "T", kind: "movie", status: "watched" });
    expect(plain.ok && "originalLanguage" in plain.entry).toBe(false);
    const t = { id: "1", externalSource: "manual", externalId: null, title: "T", kind: "movie", year: null, posterUrl: null, posterSource: null, genres: [], summary: "", status: "watched", verdict: null, rating: null, notes: null, dateWatched: null, nextUp: false, createdAt: "2026-01-01", originalLanguage: "fr" } as Title;
    expect(buildExportEntries([t], [])[0]).toMatchObject({ originalLanguage: "fr", originalTitle: null });
    process.env.NEXT_PUBLIC_LANGUAGE_COLUMNS = "1";
    const e = ok.ok ? importEntryToNew(ok.entry) : null;
    expect(e?.title).toMatchObject({ originalLanguage: "ko" });
  });
});

describe("language filter", () => {
  const t = (id: string, kind: "movie" | "tv", originalLanguage: string | null, originCountries?: string[], status: Title["status"] = "watched") =>
    ({ id, title: id, kind, status, genres: [], nextUp: false, notes: null, createdAt: "2026-01-01", year: 2000, rating: null, dateWatched: null, originalLanguage, originCountries }) as unknown as Title;
  const titles = [
    t("en1", "movie", "en"), t("en2", "tv", "en"), t("fr1", "movie", "fr"),
    t("ko-movie", "movie", "ko", ["KR"]), t("kdrama", "tv", "ko", ["KR"]), t("it1", "movie", "it"), t("ja1", "movie", "ja"),
    t("unknown", "movie", null),
  ];
  it("counts only the languages present, with Other and K-drama", () => {
    expect(languageCounts(titles).map((c) => [c.key, c.count])).toEqual([
      ["en", 2], ["fr", 1], ["ko", 2], ["it", 1], ["other", 1], ["k-drama", 1],
    ]);
    expect(languageCounts([t("a", "movie", null)])).toEqual([]); // nothing known → no dropdown
  });
  it("filters by language and by K-drama (derived from origin + kind)", () => {
    expect(filterByLanguage(titles, "fr").map((x) => x.id)).toEqual(["fr1"]);
    expect(filterByLanguage(titles, "ko").map((x) => x.id)).toEqual(["ko-movie", "kdrama"]);
    expect(filterByLanguage(titles, "k-drama").map((x) => x.id)).toEqual(["kdrama"]);
    expect(filterByLanguage(titles, "other").map((x) => x.id)).toEqual(["ja1"]);
    expect(filterByLanguage(titles, null)).toHaveLength(8);
  });
  it("works through the library query together with tab and genre", () => {
    const out = applyLibraryQuery(titles, { tab: "tv", genre: null, language: "ko", query: "", sort: "title" });
    expect(out.map((x) => x.id)).toEqual(["kdrama"]);
  });
  it("a language that vanished falls back to All", () => {
    const counts = languageCounts(titles.filter((x) => x.kind === "tv"));
    expect(resolveLanguage("fr", counts)).toBeNull();
    expect(resolveLanguage("en", counts)).toBe("en");
  });
});

describe("merge keeps working with original titles", () => {
  it("a TMDB result mapped from a French-language response keeps the English display title", () => {
    const m = mapTmdbMovie((gendarmeFr as unknown as { results: never[] }).results[0], genres, "The Gendarme of St. Tropez");
    expect(m).toMatchObject({ title: "The Gendarme of St. Tropez", originalTitle: "Le Gendarme de Saint-Tropez" });
    expect(mergeResults("Le Gendarme de Saint-Tropez", m ? [m] : [], [])[0].originalTitle).toBe("Le Gendarme de Saint-Tropez");
  });
});

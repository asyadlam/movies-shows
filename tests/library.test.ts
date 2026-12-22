import { describe, expect, it } from "vitest";
import {
  applyLibraryQuery,
  computeStats,
  deriveGenres,
  seasonProgressLine,
  sortTitles,
} from "@/lib/library";
import { rowToSeason, rowToTitle, type SeasonRow, type TitleRow } from "@/lib/db";
import type { Season } from "@/lib/types";

const row = (over: Partial<TitleRow>): TitleRow => ({
  id: "id",
  user_id: "u",
  external_source: "manual",
  external_id: null,
  title: "T",
  kind: "movie",
  year: 2000,
  poster_url: null,
  poster_source: null,
  genres: [],
  summary: null,
  status: "watched",
  verdict: null,
  rating: null,
  notes: null,
  date_watched: null,
  next_up: false,
  created_at: "2026-12-19T10:00:00+00:00",
  ...over,
});

describe("stats on database rows", () => {
  const titles = [
    row({ id: "1", rating: 5, date_watched: "2026-03-01" }),
    row({ id: "2", rating: 4, date_watched: "2025-12-31" }),
    row({ id: "3", rating: null, date_watched: "2026-11-20" }),
    row({ id: "4", status: "want-to-watch" }),
  ].map(rowToTitle);

  it("averages rated titles only", () => {
    expect(computeStats(titles, [], 2026).averageRating).toBe(4.5);
  });
  it("has no average when nothing is rated", () => {
    expect(computeStats([rowToTitle(row({}))], [], 2026).averageRating).toBeNull();
    expect(computeStats([], [], 2026).averageRating).toBeNull();
  });
  it("counts titles watched in the given year by dateWatched", () => {
    expect(computeStats(titles, [], 2026).watchedThisYear).toBe(2);
    expect(computeStats(titles, [], 2025).watchedThisYear).toBe(1);
  });
  it("leaves watchedThisYear unknown until the year is known (prerender)", () => {
    expect(computeStats(titles, []).watchedThisYear).toBeNull();
  });
});

describe("library views on real (Postgres-shaped) data", () => {
  it("sorts Recently added by time even when timestamp fraction digits differ", () => {
    const list = [
      rowToTitle(row({ id: "a", created_at: "2026-12-19T10:00:00.5+00:00" })),
      rowToTitle(row({ id: "b", created_at: "2026-12-19T10:00:00.123456+00:00" })),
      rowToTitle(row({ id: "c", created_at: "2026-12-19T10:00:01+00:00" })),
      rowToTitle(row({ id: "d", created_at: "2026-12-19T09:59:59.999+00:00" })),
    ];
    expect(sortTitles(list, "recent").map((t) => t.id)).toEqual(["c", "a", "b", "d"]);
  });

  it("filters, searches and floats Next up on titles with null genres / notes", () => {
    const list = [
      row({ id: "1", title: "Amélie", status: "want-to-watch", genres: null, notes: null }),
      row({ id: "2", title: "Severance", kind: "tv", status: "want-to-watch", genres: ["Sci-Fi"], next_up: true }),
      row({ id: "3", title: "Heat", genres: ["Crime"], notes: "great, rewatch" }),
    ].map(rowToTitle);
    const q = (over: Partial<Parameters<typeof applyLibraryQuery>[1]>) =>
      applyLibraryQuery(list, { tab: "all", genre: null, query: "", sort: "title", ...over }).map((t) => t.id);
    expect(q({ tab: "want" })).toEqual(["2", "1"]);
    expect(q({ tab: "tv" })).toEqual(["2"]);
    expect(q({ genre: "Crime" })).toEqual(["3"]);
    expect(q({ query: "amelie" })).toEqual(["1"]);
    expect(q({ query: "REWATCH" })).toEqual(["3"]);
    expect(deriveGenres(list)).toEqual(["Crime", "Sci-Fi"]);
  });
});

describe("progress line", () => {
  const s = (n: number, total: number | null, watched: number, done = false): Season =>
    rowToSeason({
      id: `s${n}`,
      title_id: "t",
      season_number: n,
      episodes_total: total,
      episodes_watched: watched,
      watched: done,
      verdict: null,
      note: null,
    } as SeasonRow);

  it("stays accurate after season shortcuts", () => {
    expect(seasonProgressLine([s(1, 9, 9, true), s(2, 10, 4)])).toBe("S2 of 2 · on E5");
    expect(seasonProgressLine([s(1, 9, 9, true), s(2, 10, 10, true)])).toBe("All 2 seasons complete");
    expect(seasonProgressLine([s(1, 9, 0), s(2, 10, 0)])).toBe("2 seasons · not started");
  });
  it("never points past the last episode of a season that was un-ticked", () => {
    expect(seasonProgressLine([s(1, 9, 9, false)])).toBe("S1 of 1 · on E9");
  });
  it("handles a manually added season with an unknown total", () => {
    expect(seasonProgressLine([s(1, 9, 9, true), s(2, null, 0)])).toBe("S2 of 2 · on E1");
  });
});


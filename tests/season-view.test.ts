import { describe, expect, it } from "vitest";
import {
  cardProgressLine,
  chipLabel,
  chipState,
  chipTogglePatch,
  defaultSelectedSeason,
  seasonDots,
  selectedSeasonLine,
} from "@/lib/season-view";
import { genreCounts, resolveGenre, applyLibraryQuery } from "@/lib/library";
import { markSeasonComplete, markSeasonNotStarted } from "@/lib/db";
import type { Season, Title } from "@/lib/types";

const season = (n: number, over: Partial<Season> = {}): Season => ({
  id: `s${n}`, titleId: "t", seasonNumber: n, episodesTotal: 10, episodesWatched: 0, watched: false, verdict: "liked", note: "keep me", ...over,
});
const done = (n: number) => season(n, { episodesWatched: 10, watched: true });

describe("card line", () => {
  it("mid-season: position and next episode", () => {
    expect(cardProgressLine("watching", [done(1), season(2, { episodesWatched: 5 }), season(3)])).toBe("S2 E5 of 10 · next E6");
  });
  it("season finale points at the next season", () => {
    expect(cardProgressLine("watching", [done(1), season(2)])).toBe("S1 E10 of 10 · next S2 E1");
  });
  it("finished / not started / want to watch", () => {
    expect(cardProgressLine("watched", [done(1), done(2), done(3)])).toBe("Finished · 3 seasons");
    expect(cardProgressLine("watching", [season(1), season(2), season(3)])).toBe("Not started · 3 seasons");
    expect(cardProgressLine("want-to-watch", [season(1), season(2)])).toBe("Want to watch");
    expect(cardProgressLine("watched", [done(1)])).toBe("Finished · 1 season");
  });
  it("unannounced total, no seasons", () => {
    expect(cardProgressLine("watching", [season(1, { episodesTotal: null, episodesWatched: 3 })])).toBe("S1 E3 · next E4");
    expect(cardProgressLine("watching", [])).toBeNull();
  });
  it("dots: complete / in progress / not started", () => {
    expect(seasonDots([done(1), season(2, { episodesWatched: 4 }), season(3)]).map((d) => d.state)).toEqual(["complete", "in-progress", "not-started"]);
    expect(seasonDots(Array.from({ length: 20 }, (_, i) => season(i + 1)), 12)).toHaveLength(12);
  });
});

describe("chips", () => {
  it("labels and states", () => {
    expect(chipLabel(done(1))).toBe("S1 ✓");
    expect(chipLabel(season(2, { episodesWatched: 5 }))).toBe("S2 · E5/10");
    expect(chipLabel(season(2, { episodesWatched: 5, episodesTotal: null }))).toBe("S2 · E5/?");
    expect(chipLabel(season(3))).toBe("S3");
    expect(chipState(season(3))).toBe("not-started");
  });
  it("the ✓ toggles only that season, with the existing complete / reset semantics (verdict and note untouched)", () => {
    const s = season(2, { episodesWatched: 5 });
    expect(chipTogglePatch(s)).toEqual(markSeasonComplete(s));
    expect(chipTogglePatch(done(1))).toEqual(markSeasonNotStarted());
    for (const patch of [chipTogglePatch(s), chipTogglePatch(done(1))]) {
      expect(Object.keys(patch)).not.toContain("verdict");
      expect(Object.keys(patch)).not.toContain("note");
    }
  });
  it("selected season defaults to where you are", () => {
    expect(defaultSelectedSeason([done(1), season(2, { episodesWatched: 5 }), season(3)])).toBe(2);
    expect(defaultSelectedSeason([done(1), season(2)])).toBe(2);
    expect(defaultSelectedSeason([done(1), done(2)])).toBe(2);
    expect(defaultSelectedSeason([season(1), season(2)])).toBe(1);
    expect(defaultSelectedSeason([])).toBeNull();
  });
  it("selected season line", () => {
    expect(selectedSeasonLine(season(2, { episodesWatched: 5 }))).toBe("Season 2 — episode 5 of 10");
    expect(selectedSeasonLine(done(1))).toBe("Season 1 — episode 10 of 10");
    expect(selectedSeasonLine(season(3))).toBe("Season 3 — not started (10 episodes)");
  });
});

const title = (id: string, genres: string[], over: Partial<Title> = {}) =>
  ({ id, title: id, kind: "movie", status: "watched", genres, nextUp: false, notes: null, createdAt: "2026-01-01", year: 2000, rating: null, dateWatched: null, ...over }) as Title;

describe("genre dropdown logic", () => {
  const titles = [title("a", ["Drama", "Crime"]), title("b", ["Drama"]), title("c", ["Comedy"], { kind: "tv" })];
  it("counts titles per genre, alphabetized", () => {
    expect(genreCounts(titles)).toEqual([
      { genre: "Comedy", count: 1 },
      { genre: "Crime", count: 1 },
      { genre: "Drama", count: 2 },
    ]);
  });
  it("selecting a genre filters exactly as the chips did", () => {
    expect(applyLibraryQuery(titles, { tab: "all", genre: "Drama", query: "", sort: "title" }).map((t) => t.id)).toEqual(["a", "b"]);
  });
  it("a genre that vanished falls back to All", () => {
    const counts = genreCounts(titles);
    expect(resolveGenre("Drama", counts)).toBe("Drama");
    expect(resolveGenre("Horror", counts)).toBeNull();
    expect(resolveGenre(null, counts)).toBeNull();
  });
});

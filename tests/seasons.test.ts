import { describe, expect, it } from "vitest";
import { describeRefresh, parseSeasonInput, planSeasonRefresh } from "@/lib/seasons";
import type { SeasonDraft } from "@/lib/search";
import type { Season } from "@/lib/types";

const have = (n: number, total: number | null, over: Partial<Season> = {}): Season => ({
  id: `s${n}`,
  titleId: "t",
  seasonNumber: n,
  episodesTotal: total,
  episodesWatched: 0,
  watched: false,
  verdict: null,
  note: null,
  ...over,
});
const draft = (n: number, total: number | null): SeasonDraft => ({
  seasonNumber: n,
  episodesTotal: total,
  episodesWatched: 0,
  watched: false,
  verdict: null,
  note: "",
});

describe("planSeasonRefresh", () => {
  const existing = [
    have(1, 9, { watched: true, episodesWatched: 9, verdict: "favorite", note: "keep" }),
    have(2, 10, { episodesWatched: 4 }),
    have(3, null),
  ];

  it("adds missing season numbers with their totals", () => {
    const plan = planSeasonRefresh(existing, [draft(1, 9), draft(2, 10), draft(3, null), draft(4, 8)]);
    expect(plan.toAdd.map((s) => [s.seasonNumber, s.episodesTotal])).toEqual([[4, 8]]);
    expect(plan.toUpdate).toEqual([]);
  });

  it("updates a changed total, including filling in an unannounced one", () => {
    const plan = planSeasonRefresh(existing, [draft(1, 9), draft(2, 12), draft(3, 10)]);
    expect(plan.toUpdate).toEqual([
      { seasonId: "s2", seasonNumber: 2, from: 10, to: 12 },
      { seasonId: "s3", seasonNumber: 3, from: null, to: 10 },
    ]);
    expect(plan.toAdd).toEqual([]);
  });

  it("never deletes: seasons TVMaze no longer lists are simply left alone", () => {
    const plan = planSeasonRefresh(existing, [draft(1, 9)]);
    expect(plan).toEqual({ toAdd: [], toUpdate: [] });
  });

  it("never erases a stored total when TVMaze's is unannounced", () => {
    expect(planSeasonRefresh(existing, [draft(2, null)]).toUpdate).toEqual([]);
  });

  it("plans only totals: progress, verdicts and notes aren't in the plan at all", () => {
    const plan = planSeasonRefresh(existing, [draft(1, 10)]);
    expect(plan.toUpdate).toEqual([{ seasonId: "s1", seasonNumber: 1, from: 9, to: 10 }]);
    expect(Object.keys(plan.toUpdate[0]).sort()).toEqual(["from", "seasonId", "seasonNumber", "to"]);
  });

  it("reports nothing to do when the library already matches", () => {
    const plan = planSeasonRefresh(existing, [draft(1, 9), draft(2, 10), draft(3, null)]);
    expect(plan).toEqual({ toAdd: [], toUpdate: [] });
    expect(describeRefresh([], [])).toEqual(["Already up to date"]);
  });
});

describe("describeRefresh", () => {
  it("words additions and total changes", () => {
    expect(describeRefresh([{ seasonNumber: 4 }], [{ seasonNumber: 3, to: 10 }])).toEqual([
      "Added Season 4",
      "Season 3 now has 10 episodes",
    ]);
    expect(describeRefresh([], [{ seasonNumber: 1, to: 1 }])).toEqual(["Season 1 now has 1 episode"]);
  });
});

describe("parseSeasonInput", () => {
  const existing = [{ seasonNumber: 1 }, { seasonNumber: 2 }];
  it("accepts a new number with or without an episode total", () => {
    expect(parseSeasonInput("3", "", existing)).toEqual({ ok: true, seasonNumber: 3, episodesTotal: null });
    expect(parseSeasonInput(" 3 ", " 8 ", existing)).toEqual({ ok: true, seasonNumber: 3, episodesTotal: 8 });
  });
  it("rejects duplicates, bad numbers and bad totals", () => {
    expect(parseSeasonInput("2", "", existing)).toMatchObject({ ok: false, error: "Season 2 is already in this show." });
    expect(parseSeasonInput("0", "", existing).ok).toBe(false);
    expect(parseSeasonInput("1.5", "", existing).ok).toBe(false);
    expect(parseSeasonInput("", "", existing).ok).toBe(false);
    expect(parseSeasonInput("3", "0", existing).ok).toBe(false);
    expect(parseSeasonInput("3", "abc", existing).ok).toBe(false);
  });
});

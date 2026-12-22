import { describe, expect, it } from "vitest";
import {
  derivePosition,
  planFinished,
  planNotStarted,
  planPosition,
  positionLabel,
  seasonsPositionLabel,
} from "@/lib/position";
import type { Season } from "@/lib/types";

const season = (n: number, over: Partial<Season> = {}): Season => ({
  id: `s${n}`,
  titleId: "t",
  seasonNumber: n,
  episodesTotal: 10,
  episodesWatched: 0,
  watched: false,
  verdict: null,
  note: null,
  ...over,
});

/** Severance-like: 3 seasons, S1 and S2 have verdicts/notes. */
const show = (): Season[] => [
  season(1, { verdict: "favorite", note: "great" }),
  season(2, { episodesWatched: 3, verdict: "liked" }),
  season(3, { episodesWatched: 4, note: "later" }),
];

const apply = (seasons: Season[], changes: ReturnType<typeof planFinished>["changes"]) =>
  seasons.map((s) => {
    const c = changes.find((x) => x.seasonId === s.id);
    return c ? { ...s, ...c.patch } : s;
  });

describe("planPosition", () => {
  it("completes earlier seasons, sets the chosen season, resets later ones", () => {
    const r = planPosition(show(), 2, 5);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const after = apply(show(), r.plan.changes);
    expect(after[0]).toMatchObject({ episodesWatched: 10, watched: true });
    expect(after[1]).toMatchObject({ episodesWatched: 5, watched: false });
    expect(after[2]).toMatchObject({ episodesWatched: 0, watched: false });
    expect(r.plan.hasProgress).toBe(true);
    expect(seasonsPositionLabel(after)).toBe("At S2 E5 · next: S2 E6");
  });

  it("never touches verdicts or notes", () => {
    const r = planPosition(show(), 2, 5);
    if (!r.ok) throw new Error("expected ok");
    for (const c of r.plan.changes) {
      expect(Object.keys(c.patch)).not.toContain("verdict");
      expect(Object.keys(c.patch)).not.toContain("note");
    }
    const after = apply(show(), r.plan.changes);
    expect(after[0].verdict).toBe("favorite");
    expect(after[0].note).toBe("great");
    expect(after[1].verdict).toBe("liked");
    expect(after[2].note).toBe("later");
  });

  it("marks the chosen season watched when it reaches the total", () => {
    const r = planPosition(show(), 2, 10);
    if (!r.ok) throw new Error("expected ok");
    expect(apply(show(), r.plan.changes)[1]).toMatchObject({ episodesWatched: 10, watched: true });
  });

  it("only lists seasons that actually change", () => {
    const seasons = [season(1, { episodesWatched: 10, watched: true }), season(2, { episodesWatched: 5 }), season(3)];
    const r = planPosition(seasons, 2, 5);
    expect(r.ok && r.plan.changes).toEqual([]);
  });

  it("episode 0 means starting that season", () => {
    const r = planPosition(show(), 2, 0);
    if (!r.ok) throw new Error("expected ok");
    const after = apply(show(), r.plan.changes);
    expect(after[0].watched).toBe(true);
    expect(after[1]).toMatchObject({ episodesWatched: 0, watched: false });
    expect(seasonsPositionLabel(after)).toBe("At S1 E10 · next: S2 E1");
  });

  it("rejects bad input", () => {
    expect(planPosition(show(), 9, 1).ok).toBe(false);
    expect(planPosition(show(), 2, 11).ok).toBe(false);
    expect(planPosition(show(), 2, -1).ok).toBe(false);
    expect(planPosition(show(), 2, 1.5).ok).toBe(false);
    expect(planPosition(show(), 2, Number.NaN).ok).toBe(false);
  });

  it("allows any episode number when the season total is unannounced", () => {
    const seasons = [season(1), season(2, { episodesTotal: null })];
    const r = planPosition(seasons, 2, 7);
    expect(r.ok).toBe(true);
    if (r.ok) expect(apply(seasons, r.plan.changes)[1]).toMatchObject({ episodesWatched: 7, watched: false });
  });

  it("earlier seasons with unannounced totals: marked watched, count left alone, reported", () => {
    const seasons = [season(1, { episodesTotal: null, episodesWatched: 2 }), season(2, { episodesTotal: null })];
    const r = planPosition(seasons, 2, 3);
    if (!r.ok) throw new Error("expected ok");
    expect(r.plan.unknownTotals).toEqual([1]);
    const s1 = r.plan.changes.find((c) => c.seasonNumber === 1);
    expect(s1?.patch).toEqual({ watched: true });
  });
});

describe("planNotStarted / planFinished", () => {
  it("not started resets every season to 0 and unwatched", () => {
    const after = apply(show(), planNotStarted(show()).changes);
    expect(after.every((s) => s.episodesWatched === 0 && !s.watched)).toBe(true);
    expect(seasonsPositionLabel(after)).toBe("Not started");
    expect(after[0].verdict).toBe("favorite");
    expect(planNotStarted(show()).hasProgress).toBe(false);
  });

  it("finished completes every season", () => {
    const plan = planFinished(show());
    const after = apply(show(), plan.changes);
    expect(after.every((s) => s.watched && s.episodesWatched === 10)).toBe(true);
    expect(seasonsPositionLabel(after)).toBe("Finished");
    expect(plan.hasProgress).toBe(true);
    expect(plan.unknownTotals).toEqual([]);
  });

  it("finished reports seasons without a total", () => {
    const seasons = [season(1), season(2, { episodesTotal: null })];
    const plan = planFinished(seasons);
    expect(plan.unknownTotals).toEqual([2]);
    expect(plan.changes.find((c) => c.seasonNumber === 2)?.patch).toEqual({ watched: true });
  });
});

describe("derived position label", () => {
  it("no seasons → no label", () => {
    expect(derivePosition([])).toEqual({ kind: "none" });
    expect(seasonsPositionLabel([])).toBeNull();
  });

  it("season finale of S1 points at S2 E1", () => {
    const seasons = [season(1, { episodesWatched: 10, watched: true }), season(2)];
    expect(seasonsPositionLabel(seasons)).toBe("At S1 E10 · next: S2 E1");
  });

  it("mid-season", () => {
    expect(seasonsPositionLabel([season(1, { episodesWatched: 4 }), season(2)])).toBe("At S1 E4 · next: S1 E5");
  });

  it("finale of the last season while later seasons exist → finished only when all complete", () => {
    expect(seasonsPositionLabel([season(1, { watched: true }), season(2, { watched: true })])).toBe("Finished");
  });

  it("unknown episode count in a finished season", () => {
    const seasons = [season(1, { watched: true, episodesTotal: null }), season(2, { episodesTotal: null })];
    expect(positionLabel(derivePosition(seasons))).toBe("Finished S1 · next: S2 E1");
  });
});

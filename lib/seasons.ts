/**
 * Pure season helpers: the "Refresh from TVMaze" merge and manual-season input checks.
 * No I/O, no React — unit tested.
 */
import type { SeasonDraft } from "./search";
import type { Season } from "./types";

export interface SeasonUpdate {
  seasonId: string;
  seasonNumber: number;
  from: number | null;
  to: number;
}

export interface RefreshPlan {
  /** Seasons TVMaze lists that the library doesn't have yet (progress zeroed). */
  toAdd: SeasonDraft[];
  /** Existing seasons whose episode total changed upstream. Only the total is touched. */
  toUpdate: SeasonUpdate[];
}

/**
 * Compare the library's seasons with TVMaze's current list.
 * - Missing season numbers are added with their episode totals.
 * - A known, different total replaces the stored one; an unannounced (null) total never
 *   erases a stored number.
 * - Nothing is ever deleted, and watched progress, verdicts and notes are not part of the
 *   plan at all, so they can't be reset.
 */
export function planSeasonRefresh(existing: Season[], fetched: SeasonDraft[]): RefreshPlan {
  const byNumber = new Map(existing.map((s) => [s.seasonNumber, s]));
  const plan: RefreshPlan = { toAdd: [], toUpdate: [] };
  for (const f of [...fetched].sort((a, b) => a.seasonNumber - b.seasonNumber)) {
    const have = byNumber.get(f.seasonNumber);
    if (!have) {
      plan.toAdd.push(f);
    } else if (f.episodesTotal != null && f.episodesTotal !== have.episodesTotal) {
      plan.toUpdate.push({
        seasonId: have.id,
        seasonNumber: have.seasonNumber,
        from: have.episodesTotal,
        to: f.episodesTotal,
      });
    }
  }
  return plan;
}

/** The lines shown after a refresh: "Added Season 4", "Season 3 now has 10 episodes", or "Already up to date". */
export function describeRefresh(
  added: Pick<Season, "seasonNumber">[],
  updated: Pick<SeasonUpdate, "seasonNumber" | "to">[],
): string[] {
  const lines = [
    ...[...added].sort((a, b) => a.seasonNumber - b.seasonNumber).map((s) => `Added Season ${s.seasonNumber}`),
    ...[...updated]
      .sort((a, b) => a.seasonNumber - b.seasonNumber)
      .map((s) => `Season ${s.seasonNumber} now has ${s.to} ${s.to === 1 ? "episode" : "episodes"}`),
  ];
  return lines.length ? lines : ["Already up to date"];
}

export type SeasonInput =
  | { ok: true; seasonNumber: number; episodesTotal: number | null }
  | { ok: false; error: string };

/** Check the "Add a season" form: a new whole season number and an optional episode total. */
export function parseSeasonInput(
  numberText: string,
  totalText: string,
  existing: Pick<Season, "seasonNumber">[],
): SeasonInput {
  const num = Number(numberText.trim());
  if (!numberText.trim() || !Number.isInteger(num) || num < 1 || num > 999) {
    return { ok: false, error: "Season number must be a whole number from 1 to 999." };
  }
  if (existing.some((s) => s.seasonNumber === num)) {
    return { ok: false, error: `Season ${num} is already in this show.` };
  }
  const totalRaw = totalText.trim();
  if (!totalRaw) return { ok: true, seasonNumber: num, episodesTotal: null };
  const total = Number(totalRaw);
  if (!Number.isInteger(total) || total < 1 || total > 10000) {
    return { ok: false, error: "Episodes must be a whole number of 1 or more (or leave it blank)." };
  }
  return { ok: true, seasonNumber: num, episodesTotal: total };
}

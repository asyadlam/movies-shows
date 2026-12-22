/**
 * "Where am I in this show?" — pure helpers that apply an exact position
 * ("last episode I finished was S2 E5") across all seasons, and derive the
 * current position back from season progress. No new stored field: the
 * position is always computed from each season's episodesWatched / watched.
 */
import type { SeasonPatch } from "./db";
import type { Season } from "./types";

export interface SeasonChange {
  seasonId: string;
  seasonNumber: number;
  patch: SeasonPatch;
}

export interface PositionPlan {
  /** Only seasons whose values actually change. Verdicts and notes are never included. */
  changes: SeasonChange[];
  /** Earlier seasons with no episode total: marked watched, episode count left as it was. */
  unknownTotals: number[];
  /** True when, after applying, the show has any progress at all. */
  hasProgress: boolean;
}

export type PositionResult = { ok: true; plan: PositionPlan } | { ok: false; error: string };

const MAX_EPISODE = 10000;

const sorted = (seasons: Season[]) => [...seasons].sort((a, b) => a.seasonNumber - b.seasonNumber);

/** A season counts as complete when flagged watched, or when progress has reached a known total. */
export function isSeasonComplete(s: Pick<Season, "watched" | "episodesWatched" | "episodesTotal">): boolean {
  return s.watched || (s.episodesTotal != null && s.episodesTotal > 0 && s.episodesWatched >= s.episodesTotal);
}

const hasProgress = (s: Pick<Season, "watched" | "episodesWatched">) => s.watched || s.episodesWatched > 0;

function differs(season: Season, patch: SeasonPatch): boolean {
  return (
    (patch.episodesWatched !== undefined && patch.episodesWatched !== season.episodesWatched) ||
    (patch.watched !== undefined && patch.watched !== season.watched)
  );
}

function buildPlan(seasons: Season[], patchFor: (s: Season) => SeasonPatch, unknown: (s: Season) => boolean): PositionPlan {
  const changes: SeasonChange[] = [];
  const unknownTotals: number[] = [];
  let progress = false;
  for (const s of sorted(seasons)) {
    const patch = patchFor(s);
    if (unknown(s)) unknownTotals.push(s.seasonNumber);
    if (differs(s, patch)) changes.push({ seasonId: s.id, seasonNumber: s.seasonNumber, patch });
    const after = { ...s, ...patch };
    if (hasProgress(after)) progress = true;
  }
  return { changes, unknownTotals, hasProgress: progress };
}

const completePatch = (s: Season): SeasonPatch =>
  s.episodesTotal != null ? { episodesWatched: s.episodesTotal, watched: true } : { watched: true };
const resetPatch: SeasonPatch = { episodesWatched: 0, watched: false };

/**
 * Apply "the last episode I finished was `episode` of season `seasonNumber`":
 * earlier seasons complete, the chosen season at `episode` (watched only if that reaches
 * its known total), later seasons reset to 0 / not started.
 */
export function planPosition(seasons: Season[], seasonNumber: number, episode: number): PositionResult {
  const chosen = seasons.find((s) => s.seasonNumber === seasonNumber);
  if (!chosen) return { ok: false, error: `Season ${seasonNumber} isn't in this show.` };
  if (!Number.isInteger(episode) || episode < 0) {
    return { ok: false, error: "Episode must be a whole number (0 or more)." };
  }
  if (chosen.episodesTotal != null && episode > chosen.episodesTotal) {
    return {
      ok: false,
      error: `Season ${seasonNumber} has ${chosen.episodesTotal} episode${chosen.episodesTotal === 1 ? "" : "s"}.`,
    };
  }
  if (episode > MAX_EPISODE) return { ok: false, error: "That episode number is too large." };

  const plan = buildPlan(
    seasons,
    (s) => {
      if (s.seasonNumber < seasonNumber) return completePatch(s);
      if (s.seasonNumber > seasonNumber) return resetPatch;
      return {
        episodesWatched: episode,
        watched: s.episodesTotal != null && s.episodesTotal > 0 && episode >= s.episodesTotal,
      };
    },
    (s) => s.seasonNumber < seasonNumber && s.episodesTotal == null,
  );
  return { ok: true, plan };
}

/** "Haven't started": every season back to 0 episodes, not watched. */
export function planNotStarted(seasons: Season[]): PositionPlan {
  return buildPlan(seasons, () => resetPatch, () => false);
}

/** "Finished the show": every season complete (unknown totals: flagged watched, count left alone). */
export function planFinished(seasons: Season[]): PositionPlan {
  return buildPlan(seasons, completePatch, (s) => s.episodesTotal == null);
}

// ---------------------------------------------------------------------------
// Derived position
// ---------------------------------------------------------------------------

export interface EpisodeRef {
  season: number;
  episode: number;
}

export type Position =
  | { kind: "none" }
  | { kind: "not-started" }
  | { kind: "finished" }
  /** `episode` is null when the finished season has no known episode count. */
  | { kind: "at"; season: number; episode: number | null; next: EpisodeRef | null };

/** Work out where the viewer is from season progress alone. */
export function derivePosition(seasons: Season[]): Position {
  const list = sorted(seasons);
  if (list.length === 0) return { kind: "none" };
  if (list.every(isSeasonComplete)) return { kind: "finished" };
  const progressed = list.filter(hasProgress);
  if (progressed.length === 0) return { kind: "not-started" };

  const last = progressed[progressed.length - 1];
  if (!isSeasonComplete(last)) {
    return {
      kind: "at",
      season: last.seasonNumber,
      episode: last.episodesWatched,
      next: { season: last.seasonNumber, episode: last.episodesWatched + 1 },
    };
  }
  const episode = last.episodesTotal ?? (last.episodesWatched > 0 ? last.episodesWatched : null);
  const later = list.find((s) => s.seasonNumber > last.seasonNumber);
  return {
    kind: "at",
    season: last.seasonNumber,
    episode,
    next: later ? { season: later.seasonNumber, episode: 1 } : null,
  };
}

/** "At S2 E5 · next: S2 E6", "Finished", "Not started" (null when there are no seasons). */
export function positionLabel(position: Position): string | null {
  switch (position.kind) {
    case "none":
      return null;
    case "not-started":
      return "Not started";
    case "finished":
      return "Finished";
    case "at": {
      const here = position.episode != null ? `At S${position.season} E${position.episode}` : `Finished S${position.season}`;
      return position.next ? `${here} · next: S${position.next.season} E${position.next.episode}` : here;
    }
  }
}

export function seasonsPositionLabel(seasons: Season[]): string | null {
  return positionLabel(derivePosition(seasons));
}

/** Episode number to prefill the "I'm at…" control with. */
export function positionDefaults(seasons: Season[]): { season: number; episode: number } {
  const p = derivePosition(seasons);
  const first = sorted(seasons)[0]?.seasonNumber ?? 1;
  if (p.kind === "at") return { season: p.season, episode: p.episode ?? 0 };
  if (p.kind === "finished") {
    const last = sorted(seasons)[seasons.length - 1];
    return { season: last.seasonNumber, episode: last.episodesTotal ?? last.episodesWatched };
  }
  return { season: first, episode: 0 };
}

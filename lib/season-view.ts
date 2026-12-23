/**
 * Presentation helpers for the simplified season UI: one position line for the card, season chips,
 * and the "selected season" line. Pure; all stored data and the position semantics stay in
 * lib/position.ts and lib/db.ts.
 */
import { markSeasonComplete, markSeasonNotStarted, type SeasonPatch } from "./db";
import { derivePosition, isSeasonComplete } from "./position";
import type { Season, WatchStatus } from "./types";

const sorted = (seasons: Season[]) => [...seasons].sort((a, b) => a.seasonNumber - b.seasonNumber);
const started = (s: Pick<Season, "watched" | "episodesWatched">) => s.watched || s.episodesWatched > 0;

export type ChipState = "complete" | "in-progress" | "not-started";

export function chipState(s: Season): ChipState {
  if (isSeasonComplete(s)) return "complete";
  return started(s) ? "in-progress" : "not-started";
}

/** "S1 ✓", "S2 · E5/10" (E5/? when the count isn't announced), "S3". */
export function chipLabel(s: Season): string {
  const state = chipState(s);
  if (state === "complete") return `S${s.seasonNumber} ✓`;
  if (state === "in-progress") return `S${s.seasonNumber} · E${s.episodesWatched}/${s.episodesTotal ?? "?"}`;
  return `S${s.seasonNumber}`;
}

/** The ✓ toggle on a chip: complete → reset that season; otherwise mark that season complete. Only that season. */
export function chipTogglePatch(s: Season): SeasonPatch {
  return chipState(s) === "complete" ? markSeasonNotStarted() : markSeasonComplete(s);
}

/** Which season to show first: where you are now (the next one after a finished season), or the last/first. */
export function defaultSelectedSeason(seasons: Season[]): number | null {
  const list = sorted(seasons);
  if (list.length === 0) return null;
  const p = derivePosition(list);
  if (p.kind === "finished") return list[list.length - 1].seasonNumber;
  if (p.kind === "at") {
    const here = list.find((s) => s.seasonNumber === p.season);
    if (here && !isSeasonComplete(here) ) return here.seasonNumber;
    return p.next?.season ?? p.season;
  }
  return list[0].seasonNumber;
}

/** "Season 2 — episode 5 of 10". */
export function selectedSeasonLine(s: Season): string {
  const total = s.episodesTotal == null ? "?" : String(s.episodesTotal);
  if (s.episodesWatched === 0 && !s.watched) return `Season ${s.seasonNumber} — not started${s.episodesTotal != null ? ` (${total} episodes)` : ""}`;
  const done = s.watched && s.episodesTotal != null ? s.episodesTotal : s.episodesWatched;
  return `Season ${s.seasonNumber} — episode ${done} of ${total}`;
}

/**
 * The one line on a library card for a TV show:
 * "S2 E5 of 10 · next E6", "Finished · 3 seasons", "Not started · 3 seasons", "Want to watch".
 * null when there are no seasons to describe.
 */
export function cardProgressLine(status: WatchStatus, seasons: Season[]): string | null {
  const list = sorted(seasons);
  if (list.length === 0) return null;
  const count = `${list.length} ${list.length === 1 ? "season" : "seasons"}`;
  const p = derivePosition(list);
  switch (p.kind) {
    case "none":
      return null;
    case "finished":
      return `Finished · ${count}`;
    case "not-started":
      return status === "want-to-watch" ? "Want to watch" : `Not started · ${count}`;
    case "at": {
      const here = list.find((s) => s.seasonNumber === p.season);
      if (p.episode == null) return p.next ? `Finished S${p.season} · next S${p.next.season} E${p.next.episode}` : `Finished S${p.season}`;
      const total = here?.episodesTotal != null ? ` of ${here.episodesTotal}` : "";
      const base = `S${p.season} E${p.episode}${total}`;
      if (!p.next) return base;
      return p.next.season === p.season ? `${base} · next E${p.next.episode}` : `${base} · next S${p.next.season} E${p.next.episode}`;
    }
  }
}

export interface SeasonDot {
  seasonNumber: number;
  state: ChipState;
}

/** Small dots under the card line (at most `max`; the rest are dropped, the line carries the detail). */
export function seasonDots(seasons: Season[], max = 12): SeasonDot[] {
  return sorted(seasons)
    .slice(0, max)
    .map((s) => ({ seasonNumber: s.seasonNumber, state: chipState(s) }));
}

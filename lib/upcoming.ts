/**
 * New seasons and upcoming episodes — pure helpers, no I/O.
 *
 * Nothing here is stored. TVMaze's season list and next unaired episode are
 * fetched through our own /api route; whether something is "new" is derived at
 * check time by comparing that with the seasons already in the library, so
 * adding a season clears its badge with no bookkeeping.
 */
import type { Season, Title } from "./types";

/** What /api/shows/<id>/upcoming returns for one show (dates are TVMaze calendar dates, YYYY-MM-DD). */
export interface UpcomingInfo {
  seasons: { seasonNumber: number; premiereDate: string | null; episodeCount: number | null }[];
  nextEpisode: { season: number; episode: number | null; airdate: string } | null;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (v: unknown): v is string => typeof v === "string" && ISO_DATE.test(v);

/** Map TVMaze's `seasons` and `nextepisode` embeds to UpcomingInfo. Never invents a date. */
export function mapUpcoming(seasons: unknown, nextEpisode: unknown): UpcomingInfo {
  const seen = new Set<number>();
  const list = (Array.isArray(seasons) ? seasons : [])
    .filter((s): s is Record<string, unknown> => typeof s === "object" && s !== null)
    .filter((s) => typeof s.number === "number" && s.number >= 1)
    .filter((s) => (seen.has(s.number as number) ? false : (seen.add(s.number as number), true)))
    .map((s) => ({
      seasonNumber: s.number as number,
      premiereDate: validDate(s.premiereDate) ? s.premiereDate : null,
      episodeCount: typeof s.episodeOrder === "number" && s.episodeOrder > 0 ? s.episodeOrder : null,
    }))
    .sort((a, b) => a.seasonNumber - b.seasonNumber);

  const ep = nextEpisode as Record<string, unknown> | null | undefined;
  const next =
    ep && typeof ep === "object" && typeof ep.season === "number" && ep.season >= 1 && validDate(ep.airdate)
      ? { season: ep.season, episode: typeof ep.number === "number" ? ep.number : null, airdate: ep.airdate }
      : null;
  return { seasons: list, nextEpisode: next };
}

export type UpcomingKind = "new-season" | "new-episodes";

export interface UpcomingItem {
  titleId: string;
  kind: UpcomingKind;
  seasonNumber: number;
  /** Season premiere (new-season) or the next episode's air date (new-episodes); null = not announced. */
  date: string | null;
  /** new-episodes only. */
  episode: number | null;
  /** The season is already in the library (only its premiere is still ahead). No badge, no "Add" button. */
  inLibrary: boolean;
}

/** Only TVMaze-sourced shows can be tracked; manual and TMDB-only titles never take part. */
export function isTrackable(title: Pick<Title, "kind" | "externalSource" | "externalId">): boolean {
  return title.kind === "tv" && title.externalSource === "tvmaze" && !!title.externalId && /^\d+$/.test(title.externalId);
}

/**
 * What, if anything, is coming for this show. `today` is the viewer's local date (YYYY-MM-DD).
 *  1. A season TVMaze lists that the library lacks (number above the library's highest) → new season.
 *     (Skipped for a library with no seasons at all, so a show whose seasons never saved doesn't nag.)
 *  2. Else a season already in the library whose premiere is still in the future → upcoming season (in library).
 *  3. Else the next unaired episode, when it belongs to a season the library has and is not in the past → new episodes.
 * Nothing coming → null.
 */
export function detectUpcoming(
  title: Pick<Title, "id" | "kind" | "externalSource" | "externalId">,
  librarySeasons: Pick<Season, "seasonNumber">[],
  info: UpcomingInfo,
  today: string,
): UpcomingItem | null {
  if (!isTrackable(title)) return null;
  const have = new Set(librarySeasons.map((s) => s.seasonNumber));
  const highest = librarySeasons.reduce((m, s) => Math.max(m, s.seasonNumber), 0);

  const newSeason = info.seasons.find((s) => !have.has(s.seasonNumber) && highest > 0 && s.seasonNumber > highest);
  if (newSeason) {
    return { titleId: title.id, kind: "new-season", seasonNumber: newSeason.seasonNumber, date: newSeason.premiereDate, episode: null, inLibrary: false };
  }

  // A next episode in a season we don't have yet also means a new season (TVMaze can list the episode before the season).
  const next = info.nextEpisode && info.nextEpisode.airdate >= today ? info.nextEpisode : null;
  if (next && highest > 0 && next.season > highest) {
    const premiere = info.seasons.find((s) => s.seasonNumber === next.season)?.premiereDate ?? next.airdate;
    return { titleId: title.id, kind: "new-season", seasonNumber: next.season, date: premiere, episode: null, inLibrary: false };
  }

  const future = info.seasons.find((s) => have.has(s.seasonNumber) && s.premiereDate != null && s.premiereDate > today);
  if (future) {
    return { titleId: title.id, kind: "new-season", seasonNumber: future.seasonNumber, date: future.premiereDate, episode: null, inLibrary: true };
  }

  if (next && have.has(next.season)) {
    return { titleId: title.id, kind: "new-episodes", seasonNumber: next.season, date: next.airdate, episode: next.episode, inLibrary: true };
  }
  return null;
}

/** Soonest first; items without an announced date go last (then by title id for a stable order). */
export function sortUpcoming<T extends Pick<UpcomingItem, "date" | "titleId">>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    if (a.date && b.date) return a.date < b.date ? -1 : a.date > b.date ? 1 : a.titleId.localeCompare(b.titleId);
    if (a.date) return -1;
    if (b.date) return 1;
    return a.titleId.localeCompare(b.titleId);
  });
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function parts(iso: string): { y: number; m: number; d: number } | null {
  if (!ISO_DATE.test(iso)) return null;
  const [y, m, d] = iso.split("-").map(Number);
  return m >= 1 && m <= 12 ? { y, m, d } : null;
}

/** "Mar 14, 2027". TVMaze dates are calendar dates, shown as-is (no timezone shift). */
export function formatDay(iso: string): string {
  const p = parts(iso);
  return p ? `${MONTHS[p.m - 1]} ${p.d}, ${p.y}` : iso;
}

/** "Mar 2027". */
export function formatMonth(iso: string): string {
  const p = parts(iso);
  return p ? `${MONTHS[p.m - 1]} ${p.y}` : iso;
}

/** "Season 3 premieres Mar 14, 2027", "S2 E6 airs Jan 9, 2027", "Season 3 — date not announced yet". */
export function describeUpcoming(item: UpcomingItem, today: string): string {
  if (item.kind === "new-episodes") {
    const ep = item.episode != null ? `S${item.seasonNumber} E${item.episode}` : `A new episode of Season ${item.seasonNumber}`;
    return `${ep} airs ${item.date ? formatDay(item.date) : "(date not announced yet)"}`;
  }
  if (!item.date) return `Season ${item.seasonNumber} — date not announced yet`;
  return `Season ${item.seasonNumber} ${item.date >= today ? "premieres" : "premiered"} ${formatDay(item.date)}`;
}

/** Small badge on a library card; null when the season is already in the library. */
export function badgeFor(item: UpcomingItem): string | null {
  if (item.kind === "new-episodes") return "New episodes";
  if (item.inLibrary) return null;
  return item.date ? `New season ${formatMonth(item.date)}` : "New season";
}

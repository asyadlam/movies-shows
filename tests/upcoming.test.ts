import { describe, expect, it } from "vitest";
import severanceEmbed from "./fixtures/tvmaze-show-severance-embed.json";
import {
  badgeFor,
  describeUpcoming,
  detectUpcoming,
  formatDay,
  formatMonth,
  isTrackable,
  mapUpcoming,
  sortUpcoming,
  type UpcomingInfo,
} from "@/lib/upcoming";
import { planSeasonRefresh } from "@/lib/seasons";
import type { Season, Title } from "@/lib/types";

const TODAY = "2026-12-23";

const show = (over: Partial<Title> = {}) =>
  ({ id: "t1", kind: "tv", externalSource: "tvmaze", externalId: "44933", ...over }) as Pick<
    Title,
    "id" | "kind" | "externalSource" | "externalId"
  >;
const lib = (...nums: number[]): Pick<Season, "seasonNumber">[] => nums.map((n) => ({ seasonNumber: n }));
const info = (over: Partial<UpcomingInfo> = {}): UpcomingInfo => ({
  seasons: [
    { seasonNumber: 1, premiereDate: "2022-02-18", episodeCount: 9 },
    { seasonNumber: 2, premiereDate: "2025-01-17", episodeCount: 10 },
  ],
  nextEpisode: null,
  ...over,
});

describe("mapUpcoming (TVMaze fixture shape)", () => {
  it("keeps premiere dates and counts; an unannounced date stays null", () => {
    const m = mapUpcoming(severanceEmbed._embedded.seasons, null);
    expect(m.seasons).toEqual([
      { seasonNumber: 1, premiereDate: "2022-02-18", episodeCount: 9 },
      { seasonNumber: 2, premiereDate: "2025-01-17", episodeCount: 10 },
      { seasonNumber: 3, premiereDate: null, episodeCount: null },
    ]);
    expect(m.nextEpisode).toBeNull();
  });
  it("maps the next episode and ignores malformed ones", () => {
    expect(mapUpcoming([], { season: 2, number: 6, airdate: "2027-01-09" }).nextEpisode).toEqual({ season: 2, episode: 6, airdate: "2027-01-09" });
    expect(mapUpcoming([], { season: 2, number: 6, airdate: "soon" }).nextEpisode).toBeNull();
    expect(mapUpcoming("junk", undefined)).toEqual({ seasons: [], nextEpisode: null });
  });
});

describe("detectUpcoming", () => {
  it("a TVMaze season higher than the library's highest → new season (undated stays undated)", () => {
    const i = info({ seasons: [...info().seasons, { seasonNumber: 3, premiereDate: "2027-03-14", episodeCount: 10 }] });
    expect(detectUpcoming(show(), lib(1, 2), i, TODAY)).toMatchObject({ kind: "new-season", seasonNumber: 3, date: "2027-03-14", inLibrary: false });
    const undated = info({ seasons: [...info().seasons, { seasonNumber: 3, premiereDate: null, episodeCount: null }] });
    expect(detectUpcoming(show(), lib(1, 2), undated, TODAY)).toMatchObject({ seasonNumber: 3, date: null, inLibrary: false });
  });

  it("a season in the library whose premiere is in the future → upcoming, in library (no badge)", () => {
    const i = info({ seasons: [...info().seasons, { seasonNumber: 3, premiereDate: "2027-03-14", episodeCount: null }] });
    const item = detectUpcoming(show(), lib(1, 2, 3), i, TODAY);
    expect(item).toMatchObject({ kind: "new-season", seasonNumber: 3, inLibrary: true });
    expect(item && badgeFor(item)).toBeNull();
  });

  it("next unaired episode in a season she has → new episodes", () => {
    const i = info({ nextEpisode: { season: 2, episode: 6, airdate: "2027-01-09" } });
    const item = detectUpcoming(show(), lib(1, 2), i, TODAY);
    expect(item).toMatchObject({ kind: "new-episodes", seasonNumber: 2, episode: 6, date: "2027-01-09" });
    expect(item && badgeFor(item)).toBe("New episodes");
  });

  it("a next episode in a season she doesn't have counts as a new season, dated by the season premiere or episode", () => {
    const i = info({ nextEpisode: { season: 3, episode: 1, airdate: "2027-02-01" } });
    expect(detectUpcoming(show(), lib(1, 2), i, TODAY)).toMatchObject({ kind: "new-season", seasonNumber: 3, date: "2027-02-01", inLibrary: false });
  });

  it("nothing coming → null (also for a stale next episode that has already aired)", () => {
    expect(detectUpcoming(show(), lib(1, 2), info(), TODAY)).toBeNull();
    const stale = info({ nextEpisode: { season: 2, episode: 6, airdate: "2026-12-01" } });
    expect(detectUpcoming(show(), lib(1, 2), stale, TODAY)).toBeNull();
  });

  it("a library with no seasons at all doesn't nag about every season", () => {
    expect(detectUpcoming(show(), [], info(), TODAY)).toBeNull();
  });

  it("manual, TMDB and movie titles are excluded", () => {
    const i = info({ seasons: [...info().seasons, { seasonNumber: 3, premiereDate: "2027-03-14", episodeCount: 8 }] });
    expect(detectUpcoming(show({ externalSource: "manual", externalId: null }), lib(1, 2), i, TODAY)).toBeNull();
    expect(detectUpcoming(show({ externalSource: "tmdb" }), lib(1, 2), i, TODAY)).toBeNull();
    expect(detectUpcoming(show({ kind: "movie" }), lib(1, 2), i, TODAY)).toBeNull();
    expect(isTrackable(show())).toBe(true);
    expect(isTrackable(show({ externalId: "abc" }))).toBe(false);
  });
});

describe("badge clearing after the season is added", () => {
  it("adding the season through the refresh merge removes the badge; a future premiere stays as upcoming", () => {
    const i = info({ seasons: [...info().seasons, { seasonNumber: 3, premiereDate: "2027-03-14", episodeCount: 10 }] });
    const before = detectUpcoming(show(), lib(1, 2), i, TODAY);
    expect(before && badgeFor(before)).toBe("New season Mar 2027");

    // The same merge the "Add Season N" button uses.
    const existing = [1, 2].map((n) => ({ id: `s${n}`, titleId: "t1", seasonNumber: n, episodesTotal: 9, episodesWatched: 9, watched: true, verdict: null, note: null }));
    const drafts = i.seasons.map((s) => ({ seasonNumber: s.seasonNumber, episodesTotal: s.episodeCount, episodesWatched: 0 as const, watched: false as const, verdict: null, note: "" as const }));
    const plan = planSeasonRefresh(existing, drafts);
    expect(plan.toAdd.map((d) => d.seasonNumber)).toEqual([3]);

    const after = detectUpcoming(show(), lib(1, 2, 3), i, TODAY);
    expect(after).toMatchObject({ seasonNumber: 3, inLibrary: true });
    expect(after && badgeFor(after)).toBeNull();
  });

  it("once the season premiered and is in the library, nothing is listed", () => {
    const i = info({ seasons: [...info().seasons, { seasonNumber: 3, premiereDate: "2027-03-14", episodeCount: 10 }] });
    expect(detectUpcoming(show(), lib(1, 2, 3), i, "2027-03-15")).toBeNull();
  });
});

describe("dates, wording and sorting", () => {
  it("formats calendar dates without a timezone shift", () => {
    expect(formatDay("2027-03-14")).toBe("Mar 14, 2027");
    expect(formatDay("2027-01-09")).toBe("Jan 9, 2027");
    expect(formatMonth("2027-03-14")).toBe("Mar 2027");
    expect(formatDay("garbage")).toBe("garbage");
  });

  it("describes each kind of item", () => {
    const base = { titleId: "a", episode: null, inLibrary: false };
    expect(describeUpcoming({ ...base, kind: "new-season", seasonNumber: 3, date: "2027-03-14" }, TODAY)).toBe("Season 3 premieres Mar 14, 2027");
    expect(describeUpcoming({ ...base, kind: "new-season", seasonNumber: 3, date: "2026-11-01" }, TODAY)).toBe("Season 3 premiered Nov 1, 2026");
    expect(describeUpcoming({ ...base, kind: "new-season", seasonNumber: 3, date: null }, TODAY)).toBe("Season 3 — date not announced yet");
    expect(describeUpcoming({ ...base, kind: "new-episodes", seasonNumber: 2, episode: 6, date: "2027-01-09" }, TODAY)).toBe("S2 E6 airs Jan 9, 2027");
    expect(badgeFor({ ...base, kind: "new-season", seasonNumber: 3, date: null })).toBe("New season");
  });

  it("sorts soonest first with undated items last", () => {
    const items = [
      { titleId: "c", date: null },
      { titleId: "b", date: "2027-03-14" },
      { titleId: "a", date: "2027-01-09" },
      { titleId: "d", date: "2026-12-30" },
    ];
    expect(sortUpcoming(items).map((i) => i.titleId)).toEqual(["d", "a", "b", "c"]);
  });
});

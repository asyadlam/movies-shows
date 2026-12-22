import { describe, expect, it } from "vitest";
import {
  applySeasonPatch,
  applyTitlePatch,
  classifyDbError,
  clampEpisodes,
  editsForStatus,
  localDateIso,
  markSeasonComplete,
  markSeasonNotStarted,
  nextSeasonNumber,
  editsFromTitle,
  isAuthExpiredError,
  isDuplicateError,
  normalizeEdits,
  rowToSeason,
  rowToTitle,
  seasonPatchToRow,
  seasonToInsertRow,
  stepEpisodes,
  titlePatchToRow,
  titleToInsertRow,
  toggleSeasonWatched,
  type SeasonRow,
  type TitleEdits,
  type TitleRow,
} from "@/lib/db";
import type { Season, Title } from "@/lib/types";

const titleRow: TitleRow = {
  id: "11111111-1111-1111-1111-111111111111",
  user_id: "22222222-2222-2222-2222-222222222222",
  external_source: "tvmaze",
  external_id: "44933",
  title: "Severance",
  kind: "tv",
  year: 2022,
  poster_url: "https://static.tvmaze.com/uploads/images/original_untouched/548/1371406.jpg",
  poster_source: "TVMaze API (static.tvmaze.com)",
  genres: ["Drama", "Sci-Fi", "Mystery"],
  summary: "Mark Scout leads a team at Lumon Industries.",
  status: "watching",
  verdict: "favorite",
  rating: 5,
  notes: "Wow.",
  date_watched: "2026-05-01",
  next_up: false,
  created_at: "2026-12-19T20:00:00+00:00",
  updated_at: "2026-12-19T21:00:00+00:00",
};

const seasonRow: SeasonRow = {
  id: "33333333-3333-3333-3333-333333333333",
  title_id: titleRow.id,
  season_number: 2,
  episodes_total: 10,
  episodes_watched: 7,
  watched: false,
  verdict: "liked",
  note: "Slower but great.",
};

const sampleTitle = (over: Partial<Title> = {}): Title => ({
  id: "t1",
  externalSource: "tmdb",
  externalId: "27205",
  title: "Inception",
  kind: "movie",
  year: 2010,
  posterUrl: "https://image.tmdb.org/t/p/w500/x.jpg",
  posterSource: "TMDB",
  genres: ["Action", "Sci-Fi"],
  summary: "Dreams within dreams.",
  status: "watched",
  verdict: "liked",
  rating: 4,
  notes: null,
  dateWatched: "2026-01-02",
  nextUp: false,
  createdAt: "2026-12-19T00:00:00Z",
  ...over,
});

const sampleSeason = (over: Partial<Season> = {}): Season => ({
  id: "s1",
  titleId: "t1",
  seasonNumber: 1,
  episodesTotal: 10,
  episodesWatched: 4,
  watched: false,
  verdict: null,
  note: null,
  ...over,
});

describe("row <-> app type mapping", () => {
  it("maps a titles row from snake_case to the Title type", () => {
    expect(rowToTitle(titleRow)).toEqual({
      id: titleRow.id,
      externalSource: "tvmaze",
      externalId: "44933",
      title: "Severance",
      kind: "tv",
      year: 2022,
      posterUrl: titleRow.poster_url,
      posterSource: "TVMaze API (static.tvmaze.com)",
      genres: ["Drama", "Sci-Fi", "Mystery"],
      summary: "Mark Scout leads a team at Lumon Industries.",
      status: "watching",
      verdict: "favorite",
      rating: 5,
      notes: "Wow.",
      dateWatched: "2026-05-01",
      nextUp: false,
      createdAt: "2026-12-19T20:00:00+00:00",
    });
  });

  it("handles nulls: no genres, no summary, no year, no poster, manual title", () => {
    const title = rowToTitle({
      ...titleRow,
      external_source: "manual",
      external_id: null,
      year: null,
      poster_url: null,
      poster_source: null,
      genres: null,
      summary: null,
      verdict: null,
      rating: null,
      notes: null,
      date_watched: null,
      next_up: true,
    });
    expect(title).toMatchObject({
      externalSource: "manual",
      externalId: null,
      year: null,
      posterUrl: null,
      posterSource: null,
      genres: [],
      summary: "",
      verdict: null,
      rating: null,
      notes: null,
      dateWatched: null,
      nextUp: true,
    });
  });

  it("keeps an empty genres array as an array", () => {
    expect(rowToTitle({ ...titleRow, genres: [] }).genres).toEqual([]);
  });

  it("maps a seasons row, including an unknown episode total", () => {
    expect(rowToSeason(seasonRow)).toEqual({
      id: seasonRow.id,
      titleId: titleRow.id,
      seasonNumber: 2,
      episodesTotal: 10,
      episodesWatched: 7,
      watched: false,
      verdict: "liked",
      note: "Slower but great.",
    });
    expect(rowToSeason({ ...seasonRow, episodes_total: null, verdict: null, note: null })).toMatchObject({
      episodesTotal: null,
      verdict: null,
      note: null,
    });
  });

  it("builds an insert row: snake_case, user id, no created_at, empty summary -> null", () => {
    const { id: _id, createdAt: _c, ...fields } = sampleTitle({ summary: "  " });
    void _id;
    void _c;
    const row = titleToInsertRow(fields, "user-1");
    expect(row).toEqual({
      user_id: "user-1",
      external_source: "tmdb",
      external_id: "27205",
      title: "Inception",
      kind: "movie",
      year: 2010,
      poster_url: "https://image.tmdb.org/t/p/w500/x.jpg",
      poster_source: "TMDB",
      genres: ["Action", "Sci-Fi"],
      summary: null,
      status: "watched",
      verdict: "liked",
      rating: 4,
      notes: null,
      date_watched: "2026-01-02",
      next_up: false,
    });
    expect(row).not.toHaveProperty("id");
    expect(row).not.toHaveProperty("created_at");
  });

  it("never sends an external id for manual titles, and passes an explicit id through", () => {
    const { createdAt: _c, ...fields } = sampleTitle({ externalSource: "manual", externalId: "oops", id: "abc" });
    void _c;
    const row = titleToInsertRow(fields, "u");
    expect(row.external_id).toBeNull();
    expect(row.id).toBe("abc");
  });

  it("builds a season insert row with the parent title id", () => {
    expect(seasonToInsertRow({ seasonNumber: 3, episodesTotal: null, episodesWatched: 0, watched: false, verdict: null, note: null }, "title-9")).toEqual({
      title_id: "title-9",
      season_number: 3,
      episodes_total: null,
      episodes_watched: 0,
      watched: false,
      verdict: null,
      note: null,
    });
  });
});

describe("editing a title", () => {
  const edits = (over: Partial<TitleEdits> = {}): TitleEdits => ({
    status: "watched",
    verdict: null,
    rating: null,
    genres: [],
    dateWatched: null,
    notes: "",
    nextUp: false,
    ...over,
  });

  it("starts the edit form from the current title", () => {
    expect(editsFromTitle(sampleTitle({ notes: null }))).toMatchObject({ notes: "", status: "watched", genres: ["Action", "Sci-Fi"] });
  });

  it("trims notes (empty -> null), dedupes genres, and drops blanks", () => {
    const patch = normalizeEdits(edits({ notes: "  great  ", genres: ["Drama", " Drama ", "", "Noir"] }));
    expect(patch.notes).toBe("great");
    expect(patch.genres).toEqual(["Drama", "Noir"]);
    expect(normalizeEdits(edits({ notes: "   " })).notes).toBeNull();
  });

  it("Want to Watch has no date watched; only Want to Watch can be Next up", () => {
    expect(normalizeEdits(edits({ status: "want-to-watch", dateWatched: "2026-01-01", nextUp: true }))).toMatchObject({
      dateWatched: null,
      nextUp: true,
    });
    expect(normalizeEdits(edits({ status: "watched", dateWatched: "2026-01-01", nextUp: true }))).toMatchObject({
      dateWatched: "2026-01-01",
      nextUp: false,
    });
  });

  it("applies a patch to a title and maps it to update columns", () => {
    const patch = normalizeEdits(edits({ status: "want-to-watch", rating: 3, verdict: "liked", genres: ["Drama"], nextUp: true }));
    expect(applyTitlePatch(sampleTitle(), patch)).toMatchObject({ status: "want-to-watch", rating: 3, nextUp: true, dateWatched: null });
    expect(titlePatchToRow(patch)).toEqual({
      status: "want-to-watch",
      verdict: "liked",
      rating: 3,
      genres: ["Drama"],
      date_watched: null,
      notes: null,
      next_up: true,
    });
  });
});

describe("season progress", () => {
  it("clamps episodes to 0..total (or just >= 0 when the total is unknown)", () => {
    expect(clampEpisodes(-3, 10)).toBe(0);
    expect(clampEpisodes(14, 10)).toBe(10);
    expect(clampEpisodes(14, null)).toBe(14);
    expect(clampEpisodes(2.9, 10)).toBe(2);
    expect(clampEpisodes(Number.NaN, 10)).toBe(0);
  });

  it("steps up and down within bounds", () => {
    expect(stepEpisodes(sampleSeason({ episodesWatched: 4 }), 1)).toEqual({ episodesWatched: 5, watched: false });
    expect(stepEpisodes(sampleSeason({ episodesWatched: 0 }), -1)).toEqual({ episodesWatched: 0, watched: false });
  });

  it("reaching the total marks the season watched; stepping back clears it", () => {
    expect(stepEpisodes(sampleSeason({ episodesWatched: 9 }), 1)).toEqual({ episodesWatched: 10, watched: true });
    expect(stepEpisodes(sampleSeason({ episodesWatched: 10, watched: true }), -1)).toEqual({ episodesWatched: 9, watched: false });
    expect(stepEpisodes(sampleSeason({ episodesWatched: 10, watched: true }), 1)).toEqual({ episodesWatched: 10, watched: true });
  });

  it("with an unknown total, stepping never touches the watched flag", () => {
    expect(stepEpisodes(sampleSeason({ episodesTotal: null, episodesWatched: 3 }), 1)).toEqual({ episodesWatched: 4 });
  });

  it("toggling watched fills the progress bar when known and keeps episodes when turned off", () => {
    expect(toggleSeasonWatched(sampleSeason({ episodesWatched: 4 }))).toEqual({ watched: true, episodesWatched: 10 });
    expect(toggleSeasonWatched(sampleSeason({ episodesTotal: null, episodesWatched: 4 }))).toEqual({ watched: true });
    expect(toggleSeasonWatched(sampleSeason({ watched: true, episodesWatched: 10 }))).toEqual({ watched: false });
  });

  it("maps season patches to only the columns that changed", () => {
    expect(seasonPatchToRow({ episodesWatched: 5 })).toEqual({ episodes_watched: 5 });
    expect(seasonPatchToRow({ verdict: null, note: "x", watched: true })).toEqual({ verdict: null, note: "x", watched: true });
    expect(applySeasonPatch(sampleSeason(), { episodesWatched: 6 }).episodesWatched).toBe(6);
  });
});

describe("error classification (duplicate-error mapping)", () => {
  it("recognizes Postgres unique_violation (23505) as a duplicate", () => {
    const error = { code: "23505", message: 'duplicate key value violates unique constraint "titles_user_source_external_uniq"' };
    expect(isDuplicateError(error)).toBe(true);
    expect(classifyDbError(error)).toEqual({ kind: "duplicate", message: "This title is already in your library." });
  });

  it("does not treat other errors as duplicates", () => {
    expect(isDuplicateError({ code: "23503" })).toBe(false);
    expect(isDuplicateError({ code: "42501", message: "new row violates row-level security policy" })).toBe(false);
    expect(isDuplicateError(null)).toBe(false);
  });

  it("recognizes an expired session", () => {
    expect(isAuthExpiredError({ code: "PGRST301", message: "JWT expired" })).toBe(true);
    expect(isAuthExpiredError({ status: 401 })).toBe(true);
    expect(isAuthExpiredError({ message: "JWT expired" })).toBe(true);
    expect(isAuthExpiredError({ code: "23505" })).toBe(false);
    expect(classifyDbError({ code: "PGRST301" })).toMatchObject({ kind: "expired" });
  });

  it("falls back to a friendly message and never leaks raw database text", () => {
    const failure = classifyDbError({ code: "XX000", message: "relation \"public.titles\" does not exist" }, "Couldn't save.");
    expect(failure).toEqual({ kind: "other", message: "Couldn't save." });
    expect(JSON.stringify(failure)).not.toContain("relation");
  });
});

describe("season shortcuts", () => {
  const season = (over: Partial<Season> = {}): Season => ({
    id: "s",
    titleId: "t",
    seasonNumber: 2,
    episodesTotal: 10,
    episodesWatched: 4,
    watched: false,
    verdict: "liked",
    note: "keep me",
    ...over,
  });

  it("mark complete fills progress to the total and sets the flag", () => {
    expect(markSeasonComplete(season())).toEqual({ watched: true, episodesWatched: 10 });
    expect(applySeasonPatch(season(), markSeasonComplete(season()))).toMatchObject({
      episodesWatched: 10,
      watched: true,
      verdict: "liked",
      note: "keep me",
    });
  });
  it("mark complete with an unknown total only sets the flag", () => {
    expect(markSeasonComplete(season({ episodesTotal: null }))).toEqual({ watched: true });
  });
  it("mark not started zeroes progress, clears the flag, keeps verdict and note", () => {
    const patch = markSeasonNotStarted();
    expect(patch).toEqual({ episodesWatched: 0, watched: false });
    expect(applySeasonPatch(season({ watched: true, episodesWatched: 10 }), patch)).toMatchObject({
      episodesWatched: 0,
      watched: false,
      verdict: "liked",
      note: "keep me",
    });
  });
  it("saves a refreshed episode total as a single column", () => {
    expect(seasonPatchToRow({ episodesTotal: 12 })).toEqual({ episodes_total: 12 });
  });
  it("picks the next season number", () => {
    expect(nextSeasonNumber([])).toBe(1);
    expect(nextSeasonNumber([{ seasonNumber: 1 }, { seasonNumber: 3 }])).toBe(4);
  });
});

describe("quick status changes", () => {
  const want: Title = {
    ...rowToTitle(titleRow),
    status: "want-to-watch",
    nextUp: true,
    dateWatched: null,
    rating: 4,
    notes: "n",
  };

  it("Start watching leaves Want to Watch and clears Next up", () => {
    const edits = editsForStatus(want, "watching", "2026-12-22");
    expect(edits).toMatchObject({ status: "watching", nextUp: false, dateWatched: null, rating: 4, notes: "n" });
    expect(normalizeEdits(edits).nextUp).toBe(false);
  });
  it("Mark watched defaults the date to today and clears Next up", () => {
    expect(editsForStatus(want, "watched", "2026-12-22")).toMatchObject({
      status: "watched",
      nextUp: false,
      dateWatched: "2026-12-22",
    });
  });
  it("Mark watched keeps an existing date", () => {
    const edits = editsForStatus({ ...want, status: "watching", dateWatched: "2025-01-02" }, "watched", "2026-12-22");
    expect(edits.dateWatched).toBe("2025-01-02");
  });
  it("editing the status in the form also clears Next up and the date for non-watched", () => {
    const edits = { ...editsFromTitle(want), status: "watched" as const };
    expect(normalizeEdits(edits).nextUp).toBe(false);
    expect(normalizeEdits({ ...editsFromTitle(want), status: "want-to-watch" as const, nextUp: true }).nextUp).toBe(true);
  });
  it("formats the local date as YYYY-MM-DD", () => {
    expect(localDateIso(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
});

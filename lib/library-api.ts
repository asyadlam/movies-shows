/**
 * The cloud-saved library: every function writes straight to Supabase Postgres,
 * which is the single source of truth. Nothing here touches browser storage.
 *
 * Functions take the Supabase client as an argument so they can be tested with
 * a fake. They never throw: each returns `{ ok: true, value }` or
 * `{ ok: false, failure }` where `failure` carries a friendly message.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Season, Title } from "./types";
import {
  classifyDbError,
  rowToSeason,
  rowToTitle,
  seasonPatchToRow,
  metadataToRow,
  seasonToInsertRow,
  titlePatchToRow,
  titleToInsertRow,
  type DbFailure,
  type ErrorLike,
  type SeasonPatch,
  type SeasonRow,
  type TitleMetadata,
  type TitlePatch,
  type TitleRow,
} from "./db";

export type Db = Pick<SupabaseClient, "from">;

export type Result<T> = { ok: true; value: T } | { ok: false; failure: DbFailure };

/** A title (without id / timestamps) plus its seasons, ready to insert. */
export interface NewEntry {
  title: Omit<Title, "id" | "createdAt"> & { id?: string };
  seasons: Omit<Season, "id" | "titleId">[];
}

const PAGE = 1000; // PostgREST's default max rows per request

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const fail = <T>(error: ErrorLike | null | undefined, fallback?: string): Result<T> => ({
  ok: false,
  failure: classifyDbError(error, fallback),
});

/** Run a query function, turning thrown network errors into a failure. */
async function guard<T>(fn: () => Promise<Result<T>>, fallback?: string): Promise<Result<T>> {
  try {
    return await fn();
  } catch (error) {
    return fail<T>(error as ErrorLike, fallback);
  }
}

async function fetchAllRows<Row>(db: Db, table: "titles" | "seasons", orderBy: string) {
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from(table)
      .select("*")
      .order(orderBy, { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) return { error, rows: null };
    rows.push(...((data ?? []) as Row[]));
    if (!data || data.length < PAGE) break;
  }
  return { error: null, rows };
}

/** Load the signed-in user's titles and seasons (row-level security does the scoping). */
export function fetchLibrary(db: Db): Promise<Result<{ titles: Title[]; seasons: Season[] }>> {
  return guard(
    async () => {
      const [titles, seasons] = await Promise.all([
        fetchAllRows<TitleRow>(db, "titles", "created_at"),
        fetchAllRows<SeasonRow>(db, "seasons", "season_number"),
      ]);
      if (titles.error) return fail(titles.error, "Couldn't load your library.");
      if (seasons.error) return fail(seasons.error, "Couldn't load your library.");
      return ok({
        titles: (titles.rows ?? []).map(rowToTitle),
        seasons: (seasons.rows ?? []).map(rowToSeason),
      });
    },
    "Couldn't load your library.",
  );
}

/**
 * Insert a title, then its seasons. If the seasons insert fails, the title row
 * just created is deleted again so a half-added title is never left behind.
 * A unique-index violation comes back as `failure.kind === "duplicate"`.
 */
export function insertTitleWithSeasons(
  db: Db,
  userId: string,
  entry: NewEntry,
): Promise<Result<{ title: Title; seasons: Season[] }>> {
  return guard(async () => {
    const inserted = await db
      .from("titles")
      .insert(titleToInsertRow(entry.title, userId))
      .select()
      .single();
    if (inserted.error) return fail(inserted.error, "Couldn't add this title. Please try again.");
    const titleRow = inserted.data as TitleRow;

    let seasonRows: SeasonRow[] = [];
    if (entry.seasons.length > 0) {
      const seasonsResult = await db
        .from("seasons")
        .insert(entry.seasons.map((s) => seasonToInsertRow(s, titleRow.id)))
        .select();
      if (seasonsResult.error) {
        // Roll back: no half-added titles.
        const undo = await db.from("titles").delete().eq("id", titleRow.id);
        const base = "Couldn't add this title's seasons, so nothing was added. Please try again.";
        const message = undo.error
          ? `${base} (Cleanup also failed — if you see a partial entry, delete it and re-add.)`
          : base;
        const failure = classifyDbError(seasonsResult.error, message);
        return { ok: false, failure: failure.kind === "other" ? { kind: "other", message } : failure };
      }
      seasonRows = (seasonsResult.data ?? []) as SeasonRow[];
    }
    return ok({
      title: rowToTitle(titleRow),
      seasons: seasonRows.map(rowToSeason).sort((a, b) => a.seasonNumber - b.seasonNumber),
    });
  }, "Couldn't add this title. Please try again.");
}

export function updateTitleRow(db: Db, id: string, patch: TitlePatch): Promise<Result<Title>> {
  return guard(async () => {
    const { data, error } = await db
      .from("titles")
      .update(titlePatchToRow(patch))
      .eq("id", id)
      .select()
      .single();
    if (error) return fail(error, "Couldn't save your changes.");
    return ok(rowToTitle(data as TitleRow));
  }, "Couldn't save your changes.");
}

export function updateSeasonRow(db: Db, id: string, patch: SeasonPatch): Promise<Result<Season>> {
  return guard(async () => {
    const { data, error } = await db
      .from("seasons")
      .update(seasonPatchToRow(patch))
      .eq("id", id)
      .select()
      .single();
    if (error) return fail(error, "Couldn't save that season change.");
    return ok(rowToSeason(data as SeasonRow));
  }, "Couldn't save that season change.");
}

/** Delete a title; its seasons go with it (ON DELETE CASCADE). */
export function deleteTitleRow(db: Db, id: string): Promise<Result<null>> {
  return guard(async () => {
    const { error } = await db.from("titles").delete().eq("id", id);
    if (error) return fail(error, "Couldn't delete this title.");
    return ok(null);
  }, "Couldn't delete this title.");
}

/** Add seasons to an existing title (manual add, or "Refresh from TVMaze"). */
export function insertSeasonRows(
  db: Db,
  titleId: string,
  seasons: Omit<Season, "id" | "titleId">[],
): Promise<Result<Season[]>> {
  return guard(async () => {
    const { data, error } = await db
      .from("seasons")
      .insert(seasons.map((s) => seasonToInsertRow(s, titleId)))
      .select();
    if (error) {
      const failure = classifyDbError(error, "Couldn't add that season.");
      return {
        ok: false,
        failure:
          failure.kind === "duplicate"
            ? { kind: "duplicate", message: "That season is already in this show." }
            : failure,
      };
    }
    return ok(((data ?? []) as SeasonRow[]).map(rowToSeason).sort((a, b) => a.seasonNumber - b.seasonNumber));
  }, "Couldn't add that season.");
}

/** Delete one season. The title and its other seasons are untouched. */
export function deleteSeasonRow(db: Db, id: string): Promise<Result<null>> {
  return guard(async () => {
    const { error } = await db.from("seasons").delete().eq("id", id);
    if (error) return fail(error, "Couldn't remove that season.");
    return ok(null);
  }, "Couldn't remove that season.");
}

/** Save TMDB / TVMaze details onto an existing title (status, verdict, rating, notes are not touched). */
export function updateTitleMetadata(db: Db, id: string, meta: TitleMetadata): Promise<Result<Title>> {
  return guard(async () => {
    const { data, error } = await db
      .from("titles")
      .update(metadataToRow(meta))
      .eq("id", id)
      .select()
      .single();
    if (error) return fail(error, "Couldn't save the matched details.");
    return ok(rowToTitle(data as TitleRow));
  }, "Couldn't save the matched details.");
}

/** Re-read one title's seasons (used to show the true state after a partly failed multi-season save). */
export function fetchSeasonsForTitle(db: Db, titleId: string): Promise<Result<Season[]>> {
  return guard(async () => {
    const { data, error } = await db
      .from("seasons")
      .select("*")
      .eq("title_id", titleId)
      .order("season_number", { ascending: true });
    if (error) return fail(error, "Couldn't reload this show's seasons.");
    return ok(((data ?? []) as SeasonRow[]).map(rowToSeason));
  }, "Couldn't reload this show's seasons.");
}

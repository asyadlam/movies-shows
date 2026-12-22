import { describe, expect, it } from "vitest";
import {
  deleteSeasonRow,
  deleteTitleRow,
  fetchLibrary,
  insertSeasonRows,
  insertTitleWithSeasons,
  updateSeasonRow,
  updateTitleRow,
  type Db,
  type NewEntry,
} from "@/lib/library-api";
import { friendlyAuthError, isValidEmail, signUpLooksLikeExistingAccount } from "@/lib/auth-errors";
import { normalizeEdits } from "@/lib/db";

interface Op {
  table: string;
  action: "select" | "insert" | "update" | "delete";
  payload?: unknown;
  filters: [string, unknown][];
}
type Reply = { data?: unknown; error?: unknown };

/** A tiny stand-in for the Supabase query builder: records each call and answers from `respond`. */
function fakeDb(respond: (op: Op) => Reply | Promise<Reply>) {
  const ops: Op[] = [];
  const db = {
    from(table: string) {
      const op: Op = { table, action: undefined as unknown as Op["action"], filters: [] };
      const builder = {
        insert(payload: unknown) {
          op.action = "insert";
          op.payload = payload;
          return builder;
        },
        update(payload: unknown) {
          op.action = "update";
          op.payload = payload;
          return builder;
        },
        delete() {
          op.action = "delete";
          return builder;
        },
        select() {
          if (!op.action) op.action = "select";
          return builder;
        },
        eq(column: string, value: unknown) {
          op.filters.push([column, value]);
          return builder;
        },
        order: () => builder,
        range: () => builder,
        single: () => builder,
        then(resolve: (v: Reply) => unknown, reject: (e: unknown) => unknown) {
          ops.push(op);
          return Promise.resolve(respond(op)).then(resolve, reject);
        },
      };
      return builder;
    },
  };
  return { db: db as unknown as Db, ops };
}

const entry: NewEntry = {
  title: {
    externalSource: "tvmaze",
    externalId: "44933",
    title: "Severance",
    kind: "tv",
    year: 2022,
    posterUrl: null,
    posterSource: null,
    genres: ["Drama"],
    summary: "",
    status: "want-to-watch",
    verdict: null,
    rating: null,
    notes: null,
    dateWatched: null,
    nextUp: false,
  },
  seasons: [
    { seasonNumber: 1, episodesTotal: 9, episodesWatched: 0, watched: false, verdict: null, note: null },
    { seasonNumber: 2, episodesTotal: 10, episodesWatched: 0, watched: false, verdict: null, note: null },
  ],
};

const insertedTitleRow = {
  id: "title-1",
  user_id: "user-1",
  external_source: "tvmaze",
  external_id: "44933",
  title: "Severance",
  kind: "tv",
  year: 2022,
  poster_url: null,
  poster_source: null,
  genres: ["Drama"],
  summary: null,
  status: "want-to-watch",
  verdict: null,
  rating: null,
  notes: null,
  date_watched: null,
  next_up: false,
  created_at: "2026-12-19T00:00:00Z",
};

describe("insertTitleWithSeasons", () => {
  it("inserts the title, then its seasons tied to the new title id", async () => {
    const { db, ops } = fakeDb((op) => {
      if (op.table === "titles") return { data: insertedTitleRow };
      return {
        data: [
          { id: "s2", title_id: "title-1", season_number: 2, episodes_total: 10, episodes_watched: 0, watched: false, verdict: null, note: null },
          { id: "s1", title_id: "title-1", season_number: 1, episodes_total: 9, episodes_watched: 0, watched: false, verdict: null, note: null },
        ],
      };
    });
    const result = await insertTitleWithSeasons(db, "user-1", entry);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.title).toMatchObject({ id: "title-1", title: "Severance", summary: "" });
    expect(result.value.seasons.map((s) => s.seasonNumber)).toEqual([1, 2]);
    expect(ops.map((o) => `${o.action}:${o.table}`)).toEqual(["insert:titles", "insert:seasons"]);
    expect((ops[0].payload as { user_id: string }).user_id).toBe("user-1");
    expect((ops[1].payload as { title_id: string }[]).every((r) => r.title_id === "title-1")).toBe(true);
  });

  it("rolls back: if the seasons insert fails, the new title row is deleted and an error is returned", async () => {
    const { db, ops } = fakeDb((op) => {
      if (op.table === "titles" && op.action === "insert") return { data: insertedTitleRow };
      if (op.table === "seasons") return { error: { code: "42501", message: "row-level security" } };
      return { error: null }; // the compensating delete succeeds
    });
    const result = await insertTitleWithSeasons(db, "user-1", entry);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failure.kind).toBe("other");
    expect(result.failure.message).toMatch(/nothing was added/i);
    const cleanup = ops.find((o) => o.action === "delete");
    expect(cleanup).toMatchObject({ table: "titles", filters: [["id", "title-1"]] });
  });

  it("says so if the cleanup delete also fails", async () => {
    const { db } = fakeDb((op) => {
      if (op.table === "titles" && op.action === "insert") return { data: insertedTitleRow };
      return { error: { code: "XX000", message: "boom" } };
    });
    const result = await insertTitleWithSeasons(db, "user-1", entry);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.failure.message).toMatch(/Cleanup also failed/);
  });

  it("maps a unique-index violation on the title insert to a duplicate failure and inserts no seasons", async () => {
    const { db, ops } = fakeDb(() => ({
      error: { code: "23505", message: 'duplicate key value violates unique constraint "titles_user_source_external_uniq"' },
    }));
    const result = await insertTitleWithSeasons(db, "user-1", entry);
    expect(result).toEqual({
      ok: false,
      failure: { kind: "duplicate", message: "This title is already in your library." },
    });
    expect(ops.map((o) => o.table)).toEqual(["titles"]);
  });

  it("does not touch the seasons table for a movie (no seasons)", async () => {
    const { db, ops } = fakeDb(() => ({ data: { ...insertedTitleRow, kind: "movie", external_source: "tmdb" } }));
    const result = await insertTitleWithSeasons(db, "user-1", { ...entry, seasons: [] });
    expect(result.ok).toBe(true);
    expect(ops.map((o) => o.table)).toEqual(["titles"]);
  });

  it("turns a thrown network error into a friendly failure instead of throwing", async () => {
    const { db } = fakeDb(() => {
      throw new TypeError("Failed to fetch");
    });
    const result = await insertTitleWithSeasons(db, "user-1", entry);
    expect(result.ok).toBe(false);
  });
});

describe("other library calls", () => {
  it("loads and maps titles and seasons", async () => {
    const { db } = fakeDb((op) =>
      op.table === "titles"
        ? { data: [insertedTitleRow] }
        : { data: [{ id: "s1", title_id: "title-1", season_number: 1, episodes_total: null, episodes_watched: 0, watched: false, verdict: null, note: null }] },
    );
    const result = await fetchLibrary(db);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.titles).toHaveLength(1);
      expect(result.value.seasons[0]).toMatchObject({ titleId: "title-1", episodesTotal: null });
    }
  });

  it("reports a load failure with a friendly message", async () => {
    const { db } = fakeDb(() => ({ error: { code: "PGRST301", message: "JWT expired" } }));
    const result = await fetchLibrary(db);
    expect(result).toMatchObject({ ok: false, failure: { kind: "expired" } });
  });

  it("updates a title by id with only the editable columns", async () => {
    const { db, ops } = fakeDb(() => ({ data: { ...insertedTitleRow, rating: 4 } }));
    const patch = normalizeEdits({ status: "watched", verdict: "liked", rating: 4, genres: ["Drama"], dateWatched: "2026-01-01", notes: "ok", nextUp: false });
    const result = await updateTitleRow(db, "title-1", patch);
    expect(result.ok).toBe(true);
    expect(ops[0]).toMatchObject({ action: "update", table: "titles", filters: [["id", "title-1"]] });
    expect(Object.keys(ops[0].payload as object).sort()).toEqual(
      ["date_watched", "genres", "next_up", "notes", "rating", "status", "verdict"],
    );
  });

  it("returns a failure (so the UI can roll back) when a season update fails", async () => {
    const { db } = fakeDb(() => ({ error: { code: "XX000", message: "nope" } }));
    const result = await updateSeasonRow(db, "s1", { episodesWatched: 3 });
    expect(result).toMatchObject({ ok: false, failure: { kind: "other" } });
  });

  it("deletes a title by id (seasons cascade in the database)", async () => {
    const { db, ops } = fakeDb(() => ({ error: null }));
    expect((await deleteTitleRow(db, "title-1")).ok).toBe(true);
    expect(ops[0]).toMatchObject({ action: "delete", table: "titles", filters: [["id", "title-1"]] });
  });
});

describe("friendly auth errors", () => {
  it("maps the common Supabase auth errors to plain language", () => {
    expect(friendlyAuthError({ code: "invalid_credentials", message: "Invalid login credentials" }, "sign-in")).toMatch(/don't match/);
    expect(friendlyAuthError({ code: "user_already_exists", message: "User already registered" }, "sign-up")).toMatch(/already registered/);
    expect(friendlyAuthError({ code: "weak_password", message: "Password should be at least 6 characters" }, "sign-up")).toMatch(/too weak/);
    expect(friendlyAuthError({ code: "email_not_confirmed" }, "sign-in")).toMatch(/confirm your email/);
    expect(friendlyAuthError({ code: "over_request_rate_limit", status: 429 }, "sign-in")).toMatch(/Too many/);
    expect(friendlyAuthError({ message: "TypeError: Failed to fetch" }, "sign-in")).toMatch(/connection/);
  });

  it("falls back per action and never echoes unknown raw messages", () => {
    const msg = friendlyAuthError({ code: "weird", message: "internal gotrue stack trace" }, "sign-up");
    expect(msg).toBe("Couldn't create your account. Please try again.");
  });

  it("detects Supabase's obfuscated 'already registered' sign-up and validates emails", () => {
    expect(signUpLooksLikeExistingAccount({ identities: [] })).toBe(true);
    expect(signUpLooksLikeExistingAccount({ identities: [{}] })).toBe(false);
    expect(signUpLooksLikeExistingAccount(null)).toBe(false);
    expect(isValidEmail("a@b.co")).toBe(true);
    expect(isValidEmail("nope")).toBe(false);
  });
});

describe("season add / delete", () => {
  const seasonRowReply = {
    id: "s9",
    title_id: "title-1",
    season_number: 4,
    episodes_total: 8,
    episodes_watched: 0,
    watched: false,
    verdict: null,
    note: null,
  };

  it("inserts the new season rows for the given title", async () => {
    const { db, ops } = fakeDb(() => ({ data: [seasonRowReply] }));
    const result = await insertSeasonRows(db, "title-1", [
      { seasonNumber: 4, episodesTotal: 8, episodesWatched: 0, watched: false, verdict: null, note: null },
    ]);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value[0]).toMatchObject({ id: "s9", titleId: "title-1", seasonNumber: 4, episodesTotal: 8 });
    expect(ops[0]).toMatchObject({ table: "seasons", action: "insert" });
    expect(ops[0].payload).toEqual([
      { title_id: "title-1", season_number: 4, episodes_total: 8, episodes_watched: 0, watched: false, verdict: null, note: null },
    ]);
  });

  it("maps a duplicate season number to a friendly message", async () => {
    const { db } = fakeDb(() => ({ error: { code: "23505", message: "duplicate key" } }));
    const result = await insertSeasonRows(db, "title-1", [
      { seasonNumber: 4, episodesTotal: null, episodesWatched: 0, watched: false, verdict: null, note: null },
    ]);
    expect(result).toEqual({ ok: false, failure: { kind: "duplicate", message: "That season is already in this show." } });
  });

  it("deletes one season by id and reports failures without throwing", async () => {
    const good = fakeDb(() => ({ error: null }));
    expect((await deleteSeasonRow(good.db, "s9")).ok).toBe(true);
    expect(good.ops[0]).toMatchObject({ table: "seasons", action: "delete", filters: [["id", "s9"]] });

    const bad = fakeDb(() => {
      throw new Error("network down");
    });
    const result = await deleteSeasonRow(bad.db, "s9");
    expect(result).toMatchObject({ ok: false, failure: { kind: "other", message: "Couldn't remove that season." } });
  });

  it("refresh-style total updates write only episodes_total", async () => {
    const { db, ops } = fakeDb(() => ({ data: seasonRowReply }));
    await updateSeasonRow(db, "s9", { episodesTotal: 12 });
    expect(ops[0]).toMatchObject({ table: "seasons", action: "update", payload: { episodes_total: 12 } });
  });
});

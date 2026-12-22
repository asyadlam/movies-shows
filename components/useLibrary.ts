"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Season, Title } from "@/lib/types";
import type { SeasonDraft } from "@/lib/search";
import { buildLibraryEntry, type TitleDraft } from "@/lib/add-title";
import {
  applySeasonPatch,
  applyTitlePatch,
  normalizeEdits,
  type DbFailure,
  type SeasonPatch,
  type TitleEdits,
} from "@/lib/db";
import {
  deleteSeasonRow,
  deleteTitleRow,
  fetchLibrary,
  insertSeasonRows,
  insertTitleWithSeasons,
  updateSeasonRow,
  updateTitleRow,
  type NewEntry,
} from "@/lib/library-api";
import { describeRefresh, planSeasonRefresh } from "@/lib/seasons";
import { seasonsForTitle } from "@/lib/library";
import { importEntryToNew, type ImportEntry, type ImportSummary } from "@/lib/import";

export type LibraryStatus = "idle" | "loading" | "ready" | "error";

export type ActionResult = { ok: true } | { ok: false; error: string; duplicate?: boolean };

/** Outcome of "Refresh from TVMaze": the lines to show ("Added Season 4", "Already up to date", …). */
export type RefreshResult = { ok: true; messages: string[] } | { ok: false; error: string };

/** What the Library / detail view can do to the signed-in user's data. */
export interface LibraryActions {
  addSeason: (titleId: string, season: { seasonNumber: number; episodesTotal: number | null }) => Promise<ActionResult>;
  deleteSeason: (seasonId: string) => Promise<ActionResult>;
  refreshSeasons: (titleId: string) => Promise<RefreshResult>;
  saveTitle: (id: string, edits: TitleEdits) => Promise<ActionResult>;
  deleteTitle: (id: string) => Promise<ActionResult>;
  patchSeason: (seasonId: string, patch: SeasonPatch) => Promise<ActionResult>;
}

export interface LibraryApi {
  status: LibraryStatus;
  error: string | null;
  titles: Title[];
  seasons: Season[];
  /** Season ids with a save in flight (their controls are disabled). */
  pendingSeasonIds: ReadonlySet<string>;
  reload: () => void;
  addTitle: (draft: TitleDraft, seasons: SeasonDraft[]) => Promise<ActionResult>;
  importEntries: (
    entries: ImportEntry[],
    onProgress?: (done: number, total: number) => void,
  ) => Promise<Pick<ImportSummary, "imported" | "duplicates" | "failed">>;
  actions: LibraryActions;
}

const IMPORT_CONCURRENCY = 4;

/**
 * The signed-in user's library, loaded from and saved to Supabase.
 * Supabase is the only store: this state is just the last-loaded copy, and it is
 * never written to browser storage. `onExpired` is called when a request shows
 * the sign-in session has died.
 */
export function useLibrary(
  client: SupabaseClient | null,
  userId: string | null,
  onExpired: () => void,
): LibraryApi {
  const [status, setStatus] = useState<LibraryStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [titles, setTitles] = useState<Title[]>([]);
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [pendingSeasonIds, setPendingSeasonIds] = useState<ReadonlySet<string>>(new Set());
  const [reloadTick, setReloadTick] = useState(0);

  // Latest values for use inside async callbacks.
  const titlesRef = useRef(titles);
  const seasonsRef = useRef(seasons);
  const onExpiredRef = useRef(onExpired);
  useEffect(() => {
    titlesRef.current = titles;
    seasonsRef.current = seasons;
    onExpiredRef.current = onExpired;
  });

  // Load (or clear) when the signed-in user changes.
  useEffect(() => {
    if (!client || !userId) {
      /* eslint-disable react-hooks/set-state-in-effect -- reset when signed out */
      setStatus("idle");
      setError(null);
      setTitles([]);
      setSeasons([]);
      /* eslint-enable react-hooks/set-state-in-effect */
      return;
    }
    let current = true;
    setStatus("loading");
    setError(null);
    fetchLibrary(client).then((result) => {
      if (!current) return;
      if (result.ok) {
        setTitles(result.value.titles);
        setSeasons(result.value.seasons);
        setStatus("ready");
      } else {
        if (result.failure.kind === "expired") onExpiredRef.current();
        setError(result.failure.message);
        setStatus("error");
      }
    });
    return () => {
      current = false;
    };
  }, [client, userId, reloadTick]);

  const reload = useCallback(() => setReloadTick((n) => n + 1), []);

  const handleFailure = useCallback((failure: DbFailure) => {
    if (failure.kind === "expired") onExpiredRef.current();
    return { ok: false as const, error: failure.message, duplicate: failure.kind === "duplicate" };
  }, []);

  const addTitle = useCallback(
    async (draft: TitleDraft, seasonDrafts: SeasonDraft[]): Promise<ActionResult> => {
      if (!client || !userId) return { ok: false, error: "Please sign in first." };
      const built = buildLibraryEntry(draft, seasonDrafts, { id: "new", createdAt: "" });
      const { id: _id, createdAt: _createdAt, ...titleFields } = built.title;
      void _id;
      void _createdAt;
      const entry: NewEntry = {
        title: titleFields,
        seasons: built.seasons.map(
          ({ seasonNumber, episodesTotal, episodesWatched, watched, verdict, note }) => ({
            seasonNumber,
            episodesTotal,
            episodesWatched,
            watched,
            verdict,
            note,
          }),
        ),
      };
      const result = await insertTitleWithSeasons(client, userId, entry);
      if (!result.ok) {
        // Someone (another tab/device) may have added it already: refresh quietly.
        if (result.failure.kind === "duplicate") reload();
        return handleFailure(result.failure);
      }
      setTitles((prev) => [...prev.filter((t) => t.id !== result.value.title.id), result.value.title]);
      setSeasons((prev) => [...prev, ...result.value.seasons]);
      return { ok: true };
    },
    [client, userId, reload, handleFailure],
  );

  const saveTitle = useCallback(
    async (id: string, edits: TitleEdits): Promise<ActionResult> => {
      if (!client) return { ok: false, error: "Please sign in first." };
      const previous = titlesRef.current.find((t) => t.id === id);
      if (!previous) return { ok: false, error: "That title is no longer in your library." };
      const patch = normalizeEdits(edits);
      // Optimistic: show the change now; put the old values back if the save fails.
      setTitles((prev) => prev.map((t) => (t.id === id ? applyTitlePatch(t, patch) : t)));
      const result = await updateTitleRow(client, id, patch);
      if (!result.ok) {
        setTitles((prev) => prev.map((t) => (t.id === id ? previous : t)));
        return handleFailure(result.failure);
      }
      setTitles((prev) => prev.map((t) => (t.id === id ? result.value : t)));
      return { ok: true };
    },
    [client, handleFailure],
  );

  const deleteTitle = useCallback(
    async (id: string): Promise<ActionResult> => {
      if (!client) return { ok: false, error: "Please sign in first." };
      const result = await deleteTitleRow(client, id);
      if (!result.ok) return handleFailure(result.failure);
      setTitles((prev) => prev.filter((t) => t.id !== id));
      setSeasons((prev) => prev.filter((s) => s.titleId !== id));
      return { ok: true };
    },
    [client, handleFailure],
  );

  const patchSeason = useCallback(
    async (seasonId: string, patch: SeasonPatch): Promise<ActionResult> => {
      if (!client) return { ok: false, error: "Please sign in first." };
      const previous = seasonsRef.current.find((s) => s.id === seasonId);
      if (!previous) return { ok: false, error: "That season is no longer in your library." };
      setPendingSeasonIds((prev) => new Set(prev).add(seasonId));
      setSeasons((prev) => prev.map((s) => (s.id === seasonId ? applySeasonPatch(s, patch) : s)));
      const result = await updateSeasonRow(client, seasonId, patch);
      setPendingSeasonIds((prev) => {
        const next = new Set(prev);
        next.delete(seasonId);
        return next;
      });
      if (!result.ok) {
        setSeasons((prev) => prev.map((s) => (s.id === seasonId ? previous : s)));
        return handleFailure(result.failure);
      }
      setSeasons((prev) => prev.map((s) => (s.id === seasonId ? result.value : s)));
      return { ok: true };
    },
    [client, handleFailure],
  );

  const addSeason = useCallback(
    async (
      titleId: string,
      season: { seasonNumber: number; episodesTotal: number | null },
    ): Promise<ActionResult> => {
      if (!client) return { ok: false, error: "Please sign in first." };
      const result = await insertSeasonRows(client, titleId, [
        { ...season, episodesWatched: 0, watched: false, verdict: null, note: null },
      ]);
      if (!result.ok) return handleFailure(result.failure);
      setSeasons((prev) => [...prev, ...result.value]);
      return { ok: true };
    },
    [client, handleFailure],
  );

  const deleteSeason = useCallback(
    async (seasonId: string): Promise<ActionResult> => {
      if (!client) return { ok: false, error: "Please sign in first." };
      const result = await deleteSeasonRow(client, seasonId);
      if (!result.ok) return handleFailure(result.failure);
      setSeasons((prev) => prev.filter((s) => s.id !== seasonId));
      return { ok: true };
    },
    [client, handleFailure],
  );

  /**
   * Fetch TVMaze's current season list (through our own /api route) and merge it in:
   * add missing seasons, update changed episode totals. Never deletes a season and
   * never touches progress, verdicts or notes.
   */
  const refreshSeasons = useCallback(
    async (titleId: string): Promise<RefreshResult> => {
      if (!client) return { ok: false, error: "Please sign in first." };
      const title = titlesRef.current.find((t) => t.id === titleId);
      if (!title || title.externalSource !== "tvmaze" || !title.externalId) {
        return { ok: false, error: "Only shows added from TVMaze can be refreshed." };
      }
      let fetched: SeasonDraft[];
      try {
        const res = await fetch(`/api/shows/${encodeURIComponent(title.externalId)}/seasons`);
        const body = (await res.json().catch(() => null)) as
          | { seasons?: SeasonDraft[]; error?: string }
          | null;
        if (!res.ok || !body || !Array.isArray(body.seasons)) {
          return { ok: false, error: body?.error ?? "Couldn't load seasons from TVMaze." };
        }
        fetched = body.seasons;
      } catch {
        return { ok: false, error: "Couldn't reach TVMaze. Check your connection and try again." };
      }
      if (fetched.length === 0) {
        return { ok: true, messages: ["TVMaze doesn't list any seasons for this show yet"] };
      }

      const plan = planSeasonRefresh(seasonsForTitle(seasonsRef.current, titleId), fetched);
      let added: Season[] = [];
      const updated: { seasonNumber: number; to: number }[] = [];
      let failure: string | null = null;

      if (plan.toAdd.length > 0) {
        const result = await insertSeasonRows(
          client,
          titleId,
          plan.toAdd.map((d) => ({
            seasonNumber: d.seasonNumber,
            episodesTotal: d.episodesTotal,
            episodesWatched: 0,
            watched: false,
            verdict: null,
            note: null,
          })),
        );
        if (result.ok) {
          added = result.value;
          setSeasons((prev) => [...prev, ...result.value]);
        } else {
          if (result.failure.kind === "expired") onExpiredRef.current();
          failure = result.failure.message;
        }
      }
      for (const u of plan.toUpdate) {
        if (failure) break;
        const result = await updateSeasonRow(client, u.seasonId, { episodesTotal: u.to });
        if (result.ok) {
          updated.push({ seasonNumber: u.seasonNumber, to: u.to });
          setSeasons((prev) => prev.map((s) => (s.id === u.seasonId ? result.value : s)));
        } else {
          if (result.failure.kind === "expired") onExpiredRef.current();
          failure = result.failure.message;
        }
      }
      if (failure) {
        const done = added.length + updated.length > 0 ? ` ${describeRefresh(added, updated).join("; ")} before it stopped.` : "";
        return { ok: false, error: `${failure}${done}` };
      }
      return { ok: true, messages: describeRefresh(added, updated) };
    },
    [client],
  );

  const importEntries = useCallback<LibraryApi["importEntries"]>(
    async (entries, onProgress) => {
      const outcome = { imported: 0, duplicates: 0, failed: 0 };
      if (!client || !userId) return { ...outcome, failed: entries.length };
      let next = 0;
      let done = 0;
      const worker = async () => {
        while (next < entries.length) {
          const entry = entries[next++];
          const result = await insertTitleWithSeasons(client, userId, importEntryToNew(entry));
          if (result.ok) {
            outcome.imported += 1;
            setTitles((prev) => [...prev, result.value.title]);
            setSeasons((prev) => [...prev, ...result.value.seasons]);
          } else if (result.failure.kind === "duplicate") {
            outcome.duplicates += 1;
          } else {
            outcome.failed += 1;
            if (result.failure.kind === "expired") onExpiredRef.current();
          }
          done += 1;
          onProgress?.(done, entries.length);
        }
      };
      await Promise.all(Array.from({ length: Math.min(IMPORT_CONCURRENCY, entries.length) }, worker));
      return outcome;
    },
    [client, userId],
  );

  return {
    status,
    error,
    titles,
    seasons,
    pendingSeasonIds,
    reload,
    addTitle,
    importEntries,
    actions: { saveTitle, deleteTitle, patchSeason, addSeason, deleteSeason, refreshSeasons },
  };
}

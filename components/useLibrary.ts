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
  fetchSeasonsForTitle,
  insertSeasonRows,
  insertTitleWithSeasons,
  updateSeasonRow,
  updateTitleMetadata,
  updateTitleRow,
  type NewEntry,
} from "@/lib/library-api";
import { describeRefresh, planSeasonRefresh } from "@/lib/seasons";
import { POSTER_SOURCE_LABELS } from "@/lib/add-title";
import { seasonsForMatch } from "@/lib/enrich";
import { storableLanguage } from "@/lib/language";
import { fetchSeasonDrafts } from "@/lib/enrich-client";
import type { SearchResult } from "@/lib/search";
import type { SeasonChange } from "@/lib/position";
import { seasonsForTitle } from "@/lib/library";
import { importEntryToNew, type ImportEntry, type ImportSummary } from "@/lib/import";

export type LibraryStatus = "idle" | "loading" | "ready" | "error";

export type ActionResult = { ok: true } | { ok: false; error: string; duplicate?: boolean };

/** Outcome of "Refresh from TVMaze": the lines to show ("Added Season 4", "Already up to date", …). */
export type RefreshResult = { ok: true; messages: string[] } | { ok: false; error: string };

/** Outcome of "Find poster and details": ok may carry a note (e.g. seasons couldn't be loaded). */
export type EnrichResult = { ok: true; note?: string } | { ok: false; error: string };

/** What the Library / detail view can do to the signed-in user's data. */
export interface LibraryActions {
  enrichTitle: (titleId: string, result: SearchResult) => Promise<EnrichResult>;
  /** Save a whole-show position (several seasons) in one go; on a partial failure the true state is reloaded. */
  applySeasonChanges: (titleId: string, changes: SeasonChange[]) => Promise<ActionResult>;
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

  /**
   * "Find poster and details": attach a TMDB / TVMaze match to a manual title in place.
   * Only metadata changes (source + id, poster, year, genres if none, summary if none);
   * status, verdict, rating, notes, dates and season progress are kept. A TV title with no
   * seasons gets them from TVMaze (all watched if the show is marked watched, else 0).
   */
  const enrichTitle = useCallback(
    async (titleId: string, match: SearchResult): Promise<EnrichResult> => {
      if (!client) return { ok: false, error: "Please sign in first." };
      const title = titlesRef.current.find((t) => t.id === titleId);
      if (!title) return { ok: false, error: "That title is no longer in your library." };
      // A manual title takes the whole match. A title that already has details only accepts its own
      // entry again (to fill in language info) and keeps everything else as it is.
      const sameEntry =
        title.externalSource !== "manual" &&
        match.externalSource === title.externalSource &&
        match.externalId === title.externalId;
      if (title.externalSource !== "manual" && !sameEntry) return { ok: false, error: "This title already has details." };
      if (match.kind !== title.kind) return { ok: false, error: "That result is a different kind of title." };

      const hasSeasons = seasonsRef.current.some((s) => s.titleId === titleId);
      const drafts = title.kind === "tv" && !hasSeasons && !sameEntry ? await fetchSeasonDrafts(match.externalId) : [];

      const result = await updateTitleMetadata(client, titleId, {
        externalSource: match.externalSource,
        externalId: match.externalId,
        posterUrl: sameEntry ? title.posterUrl : (match.posterUrl ?? title.posterUrl),
        posterSource: sameEntry
          ? title.posterSource
          : (match.posterUrl ?? title.posterUrl)
            ? POSTER_SOURCE_LABELS[match.externalSource]
            : null,
        year: match.year ?? title.year,
        genres: title.genres.length > 0 ? title.genres : match.genres,
        summary: title.summary.trim() ? title.summary : match.summary,
        ...storableLanguage(match),
      });
      if (!result.ok) {
        if (result.failure.kind === "expired") onExpiredRef.current();
        return {
          ok: false,
          error:
            result.failure.kind === "duplicate"
              ? "Another title in your library already uses that match."
              : result.failure.message,
        };
      }
      setTitles((prev) => prev.map((t) => (t.id === titleId ? result.value : t)));

      if (title.kind !== "tv" || hasSeasons || sameEntry) return { ok: true };
      if (!drafts || drafts.length === 0) {
        return {
          ok: true,
          note: drafts
            ? "TVMaze lists no seasons for this show yet."
            : "Details saved, but seasons couldn't be loaded. Use “Refresh seasons from TVMaze” in a moment.",
        };
      }
      const seasonsResult = await insertSeasonRows(
        client,
        titleId,
        seasonsForMatch(title.status, drafts).map((s) => ({ ...s, note: null })),
      );
      if (!seasonsResult.ok) {
        return {
          ok: true,
          note: "Details saved, but the seasons couldn't be added. Use “Refresh seasons from TVMaze”.",
        };
      }
      setSeasons((prev) => [...prev, ...seasonsResult.value]);
      return { ok: true };
    },
    [client],
  );

  /**
   * Save several seasons' progress at once ("I'm at S2 E5"). They are written in parallel, shown
   * optimistically, and if any save fails the show's seasons are re-read so the screen shows what
   * is really saved (this is a batch of row updates, not a single database transaction).
   */
  const applySeasonChanges = useCallback(
    async (titleId: string, changes: SeasonChange[]): Promise<ActionResult> => {
      if (!client) return { ok: false, error: "Please sign in first." };
      if (changes.length === 0) return { ok: true };
      const ids = changes.map((c) => c.seasonId);
      setPendingSeasonIds((prev) => new Set([...prev, ...ids]));
      setSeasons((prev) =>
        prev.map((s) => {
          const change = changes.find((c) => c.seasonId === s.id);
          return change ? applySeasonPatch(s, change.patch) : s;
        }),
      );
      const results = await Promise.all(changes.map((c) => updateSeasonRow(client, c.seasonId, c.patch)));
      setPendingSeasonIds((prev) => {
        const next = new Set(prev);
        ids.forEach((id) => next.delete(id));
        return next;
      });
      const failed = results.find((r) => !r.ok);
      if (!failed || failed.ok) {
        setSeasons((prev) =>
          prev.map((s) => {
            const i = changes.findIndex((c) => c.seasonId === s.id);
            const r = i >= 0 ? results[i] : undefined;
            return r && r.ok ? r.value : s;
          }),
        );
        return { ok: true };
      }
      if (failed.failure.kind === "expired") onExpiredRef.current();
      const fresh = await fetchSeasonsForTitle(client, titleId);
      if (fresh.ok) {
        setSeasons((prev) => [...prev.filter((s) => s.titleId !== titleId), ...fresh.value]);
      }
      return {
        ok: false,
        error: `${failed.failure.message} Some seasons may not have saved${fresh.ok ? "; what you see now is what's saved" : ""}.`,
      };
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
    actions: {
      saveTitle,
      deleteTitle,
      patchSeason,
      addSeason,
      deleteSeason,
      refreshSeasons,
      enrichTitle,
      applySeasonChanges,
    },
  };
}

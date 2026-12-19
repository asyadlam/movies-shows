"use client";

import { useCallback, useEffect, useState } from "react";
import type { SeasonDraft } from "@/lib/search";

export type SeasonsView =
  | { status: "none" }
  | { status: "loading" }
  | { status: "done"; seasons: SeasonDraft[] }
  | { status: "error"; error: string };

type Settled =
  | { key: string; status: "done"; seasons: SeasonDraft[] }
  | { key: string; status: "error"; error: string };

/** Loads pre-filled seasons for a TVMaze show id (null = nothing to load). */
export function useShowSeasons(tvmazeId: string | null): { view: SeasonsView; retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<Settled | null>(null);
  const key = `${attempt}|${tvmazeId}`;

  useEffect(() => {
    if (!tvmazeId) return;
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch(`/api/shows/${encodeURIComponent(tvmazeId)}/seasons`, {
          signal: controller.signal,
        });
        const body = (await res.json().catch(() => null)) as
          | { seasons?: SeasonDraft[]; error?: string }
          | null;
        if (!res.ok || !body || !Array.isArray(body.seasons)) {
          setSettled({ key, status: "error", error: body?.error ?? "Couldn't load seasons." });
          return;
        }
        setSettled({ key, status: "done", seasons: body.seasons });
      } catch {
        if (controller.signal.aborted) return;
        setSettled({ key, status: "error", error: "Couldn't reach TVMaze for seasons." });
      }
    })();
    return () => controller.abort();
  }, [tvmazeId, key]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  let view: SeasonsView;
  if (!tvmazeId) view = { status: "none" };
  else if (!settled || settled.key !== key) view = { status: "loading" };
  else if (settled.status === "error") view = { status: "error", error: settled.error };
  else view = { status: "done", seasons: settled.seasons };
  return { view, retry };
}

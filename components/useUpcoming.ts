"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Season, Title } from "@/lib/types";
import { localDateIso } from "@/lib/db";
import {
  detectUpcoming,
  isTrackable,
  sortUpcoming,
  type UpcomingInfo,
  type UpcomingItem,
} from "@/lib/upcoming";

const BATCH_SIZE = 3;
const BATCH_PAUSE_MS = 300;
/** "Checking…" is only shown if the check takes longer than this. */
const SLOW_MS = 900;

type Check = { ok: true; info: UpcomingInfo } | { ok: false };

async function checkShow(tvmazeId: string): Promise<Check> {
  try {
    const res = await fetch(`/api/shows/${encodeURIComponent(tvmazeId)}/upcoming`);
    if (!res.ok) return { ok: false };
    const body = (await res.json()) as Partial<UpcomingInfo> | null;
    if (!body || !Array.isArray(body.seasons)) return { ok: false };
    return { ok: true, info: { seasons: body.seasons, nextEpisode: body.nextEpisode ?? null } };
  } catch {
    return { ok: false };
  }
}

export interface UpcomingState {
  /** Soonest first, including shows whose date isn't announced (last). */
  items: UpcomingItem[];
  /** Number of TVMaze shows being tracked. */
  tracked: number;
  checking: boolean;
  /** True once a check has run longer than a moment (for a subtle "checking…" line). */
  slow: boolean;
  /** Shows the last check couldn't reach TVMaze for. */
  failed: number;
  /** A check has finished at least once this session. */
  checkedOnce: boolean;
  /** Re-check every tracked show now. */
  check: () => void;
}

/**
 * Checks tracked (TVMaze) shows for new seasons / episodes once when the signed-in library is ready,
 * then on demand. Results are kept in memory only; "what's new" is re-derived from the current
 * seasons on every render, so adding a season clears its badge immediately.
 */
export function useUpcoming(titles: Title[], seasons: Season[], ready: boolean, accountKey: string): UpcomingState {
  const [results, setResults] = useState<Record<string, Check>>({});
  const [checking, setChecking] = useState(false);
  const [slow, setSlow] = useState(false);
  const [checkedOnce, setCheckedOnce] = useState(false);
  const runId = useRef(0);
  const titlesRef = useRef(titles);
  useEffect(() => {
    titlesRef.current = titles;
  });

  const trackedIds = useMemo(
    () => [...new Set(titles.filter(isTrackable).map((t) => t.externalId as string))],
    [titles],
  );

  const run = useCallback(async () => {
    const ids = [...new Set(titlesRef.current.filter(isTrackable).map((t) => t.externalId as string))];
    const id = ++runId.current;
    if (ids.length === 0) {
      setResults({});
      setChecking(false);
      setCheckedOnce(true);
      return;
    }
    setChecking(true);
    setSlow(false);
    const timer = setTimeout(() => {
      if (runId.current === id) setSlow(true);
    }, SLOW_MS);
    const fresh: Record<string, Check> = {};
    for (let i = 0; i < ids.length; i += BATCH_SIZE) {
      const batch = ids.slice(i, i + BATCH_SIZE);
      const outcomes = await Promise.all(batch.map((x) => checkShow(x)));
      if (runId.current !== id) return; // a newer check (or sign-out) superseded this one
      batch.forEach((x, k) => (fresh[x] = outcomes[k]));
      setResults((prev) => ({ ...prev, ...fresh }));
      if (i + BATCH_SIZE < ids.length) await new Promise((r) => setTimeout(r, BATCH_PAUSE_MS));
    }
    clearTimeout(timer);
    if (runId.current !== id) return;
    setChecking(false);
    setSlow(false);
    setCheckedOnce(true);
  }, []);

  // Automatic check: once per account when the library is ready. Later changes use the button.
  const autoRan = useRef<string | null>(null);
  useEffect(() => {
    if (!ready) return;
    if (autoRan.current === accountKey) return;
    autoRan.current = accountKey;
    void run();
    const current = runId;
    return () => {
      // Leaving the account invalidates any in-flight check.
      current.current++;
    };
  }, [ready, accountKey, run]);

  const items = useMemo(() => {
    if (!ready || Object.keys(results).length === 0) return [];
    const today = localDateIso();
    const out: UpcomingItem[] = [];
    for (const t of titles) {
      if (!isTrackable(t)) continue;
      const r = results[t.externalId as string];
      if (!r || !r.ok) continue;
      const item = detectUpcoming(t, seasons.filter((s) => s.titleId === t.id), r.info, today);
      if (item) out.push(item);
    }
    return sortUpcoming(out);
  }, [titles, seasons, results, ready]);

  const failed = trackedIds.filter((id) => results[id] && !results[id].ok).length;

  return { items, tracked: trackedIds.length, checking, slow, failed, checkedOnce, check: () => void run() };
}

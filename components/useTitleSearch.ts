"use client";

import { useCallback, useEffect, useState } from "react";
import {
  MIN_QUERY_LENGTH,
  type SearchErrorBody,
  type SearchResult,
  type SearchSource,
  type SearchSuccessBody,
  type SourceStatus,
} from "@/lib/search";

export const SEARCH_DEBOUNCE_MS = 300;

export type SearchView =
  | { status: "idle" }
  | { status: "loading" }
  | {
      status: "done";
      results: SearchResult[];
      partial: boolean;
      failedSources: SearchSource[];
      sources?: Record<SearchSource, SourceStatus>;
    }
  | { status: "error"; error: string; sources?: Record<SearchSource, SourceStatus> };

type Settled =
  | { key: string; status: "done"; body: SearchSuccessBody }
  | { key: string; status: "error"; error: string; sources?: Record<SearchSource, SourceStatus> };

function cleanQuery(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

/** Debounced call to /api/search. Status is derived, never set synchronously. */
export function useTitleSearch(rawQuery: string): { view: SearchView; retry: () => void } {
  const query = cleanQuery(rawQuery);
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<Settled | null>(null);
  const key = `${attempt}|${query}`;

  useEffect(() => {
    if (query.length < MIN_QUERY_LENGTH) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`, {
          signal: controller.signal,
        });
        const body = (await res.json().catch(() => null)) as
          | SearchSuccessBody
          | SearchErrorBody
          | null;
        if (!res.ok || !body || !("results" in body)) {
          const error =
            body && "error" in body && body.error ? body.error : "Search failed. Please try again.";
          const sources = body && "sources" in body ? body.sources : undefined;
          setSettled({ key, status: "error", error, sources });
          return;
        }
        setSettled({ key, status: "done", body });
      } catch {
        if (controller.signal.aborted) return;
        setSettled({
          key,
          status: "error",
          error: "Couldn't reach search. Check your connection and try again.",
        });
      }
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, key]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  let view: SearchView;
  if (query.length < MIN_QUERY_LENGTH) view = { status: "idle" };
  else if (!settled || settled.key !== key) view = { status: "loading" };
  else if (settled.status === "error")
    view = { status: "error", error: settled.error, sources: settled.sources };
  else
    view = {
      status: "done",
      results: settled.body.results,
      partial: settled.body.partial,
      failedSources: settled.body.failedSources,
      sources: settled.body.sources,
    };
  return { view, retry };
}

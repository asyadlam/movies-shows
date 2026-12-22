"use client";

import { useState } from "react";
import type { Season, Title } from "@/lib/types";
import { editsForStatus, localDateIso } from "@/lib/db";
import {
  planFinished,
  planNotStarted,
  planPosition,
  positionDefaults,
  type PositionPlan,
} from "@/lib/position";
import { ghostButtonClass, inputClass, Notice, primaryButtonClass } from "./form-bits";
import type { LibraryActions } from "./useLibrary";

type Message = { tone: "info" | "error"; text: string };

function seasonList(numbers: number[]): string {
  return numbers.length === 1 ? `Season ${numbers[0]} has` : `Seasons ${numbers.join(", ")} have`;
}

/**
 * "I'm at…": say where you are in a show — the last episode you finished — and every season
 * follows: earlier seasons complete, that season at that episode, later seasons reset. Verdicts and
 * notes are never touched. Also one-tap "Haven't started" and "Finished the show".
 */
export function PositionPanel({
  title,
  seasons,
  actions,
}: {
  title: Title;
  seasons: Season[];
  actions: LibraryActions;
}) {
  const defaults = positionDefaults(seasons);
  const [seasonNumber, setSeasonNumber] = useState(defaults.season);
  const [episodeText, setEpisodeText] = useState(String(defaults.episode));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [offerWatched, setOfferWatched] = useState(false);

  const chosen = seasons.find((s) => s.seasonNumber === seasonNumber) ?? seasons[0];
  const total = chosen?.episodesTotal ?? null;

  const run = async (plan: PositionPlan, finished = false) => {
    setMessage(null);
    setOfferWatched(false);
    const movesToWatching = title.status === "want-to-watch" && plan.hasProgress;
    if (plan.changes.length === 0 && !movesToWatching) {
      setMessage({ tone: "info", text: "Already at that position — nothing to change." });
      if (finished && title.status !== "watched") setOfferWatched(true);
      return;
    }
    setBusy(true);
    const saved = await actions.applySeasonChanges(title.id, plan.changes);
    if (!saved.ok) {
      setBusy(false);
      setMessage({ tone: "error", text: saved.error });
      return;
    }
    const parts: string[] = [`Saved. ${plan.changes.length} season${plan.changes.length === 1 ? "" : "s"} updated.`];
    if (plan.unknownTotals.length > 0) {
      parts.push(
        `${seasonList(plan.unknownTotals)} no episode count, so I marked ${plan.unknownTotals.length === 1 ? "it" : "them"} watched and left the episode count as it was.`,
      );
    }
    let tone: Message["tone"] = "info";
    if (movesToWatching) {
      const moved = await actions.saveTitle(title.id, editsForStatus(title, "watching", localDateIso()));
      if (moved.ok) parts.push("Moved from Want to Watch to Watching.");
      else {
        tone = "error";
        parts.push(`Couldn't move it to Watching (${moved.error}).`);
      }
    }
    setBusy(false);
    setMessage({ tone, text: parts.join(" ") });
    if (finished && title.status !== "watched") setOfferWatched(true);
  };

  const apply = () => {
    const planned = planPosition(seasons, seasonNumber, Number(episodeText.trim() === "" ? NaN : episodeText));
    if (!planned.ok) return setMessage({ tone: "error", text: planned.error });
    void run(planned.plan);
  };

  const markWatched = async () => {
    setBusy(true);
    const res = await actions.saveTitle(title.id, editsForStatus(title, "watched", localDateIso()));
    setBusy(false);
    setOfferWatched(false);
    setMessage(
      res.ok
        ? { tone: "info", text: "Marked as watched." }
        : { tone: "error", text: `${res.error} The status was not changed.` },
    );
  };

  return (
    <div className="mb-3 rounded-2xl bg-plum/60 p-3.5" data-testid="position-panel">
      <p className="text-sm font-semibold text-ink">I&apos;m at…</p>
      <p className="text-xs text-mauve">Pick the last episode you finished. All seasons follow.</p>

      <form
        className="mt-3 grid grid-cols-[1fr_1fr] items-end gap-2 sm:grid-cols-[1fr_1fr_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          apply();
        }}
      >
        <label className="grid gap-1 text-xs text-mauve">
          Season
          <select
            value={chosen?.seasonNumber ?? ""}
            disabled={busy}
            onChange={(e) => {
              const n = Number(e.target.value);
              setSeasonNumber(n);
              setEpisodeText(String(seasons.find((s) => s.seasonNumber === n)?.episodesWatched ?? 0));
            }}
            className={`${inputClass} min-h-10`}
          >
            {seasons.map((s) => (
              <option key={s.id} value={s.seasonNumber}>
                Season {s.seasonNumber}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-mauve">
          Episode
          <input
            inputMode="numeric"
            value={episodeText}
            disabled={busy}
            onChange={(e) => setEpisodeText(e.target.value)}
            aria-describedby="position-hint"
            className={`${inputClass} min-h-10`}
          />
        </label>
        <button type="submit" disabled={busy} className={`${primaryButtonClass} col-span-2 min-h-10 sm:col-span-1`}>
          {busy ? "Saving…" : "Set position"}
        </button>
      </form>
      <p id="position-hint" className="mt-1.5 text-xs text-mauve/80">
        {total != null
          ? `Season ${chosen.seasonNumber} has ${total} episode${total === 1 ? "" : "s"}. 0 means “starting this season”.`
          : "Episode count not announced yet — any number works."}
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => void run(planNotStarted(seasons))} className={ghostButtonClass}>
          Haven&apos;t started
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void run(planFinished(seasons), true)}
          className={ghostButtonClass}
        >
          Finished the show
        </button>
      </div>

      {message && (
        <div className="mt-3">
          <Notice tone={message.tone}>{message.text}</Notice>
        </div>
      )}
      {offerWatched && (
        <div role="alertdialog" aria-label="Mark as watched?" className="mt-3 rounded-2xl bg-surface p-3 ring-1 ring-inset ring-lavender/30">
          <p className="text-sm text-ink">
            That&apos;s every season. Mark “{title.title}” as watched
            {title.dateWatched ? "" : ` (date: today)`}?
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => void markWatched()} className={primaryButtonClass}>
              Mark watched
            </button>
            <button type="button" disabled={busy} onClick={() => setOfferWatched(false)} className={ghostButtonClass}>
              Not now
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

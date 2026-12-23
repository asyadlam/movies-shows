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
  onApplied,
}: {
  title: Title;
  seasons: Season[];
  actions: LibraryActions;
  /** Called with the season you set the position in, so the detail view can show it. */
  onApplied?: (seasonNumber: number) => void;
}) {
  const defaults = positionDefaults(seasons);
  const [seasonNumber, setSeasonNumber] = useState(defaults.season);
  // What you've typed in the episode box; null = untouched, so the box follows the saved progress of the
  // chosen season (the stepper, chips and "Set" all update it). Picking another season clears it for you to type.
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [offerWatched, setOfferWatched] = useState(false);

  const chosen = seasons.find((s) => s.seasonNumber === seasonNumber) ?? seasons[0];
  const episodeText = draft ?? String(chosen?.episodesWatched ?? defaults.episode);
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
    void run(planned.plan).then(() => {
      setDraft(null);
      onApplied?.(seasonNumber);
    });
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
    <div className="mt-3" data-testid="position-panel">
      <form
        className="flex flex-wrap items-center gap-2"
        aria-label="I'm at"
        onSubmit={(e) => {
          e.preventDefault();
          apply();
        }}
      >
        <span className="text-sm font-medium text-ink">I&apos;m at</span>
        <select
          aria-label="Season"
          value={chosen?.seasonNumber ?? ""}
          disabled={busy}
          onChange={(e) => {
            const n = Number(e.target.value);
            setSeasonNumber(n);
            setDraft("");
          }}
          className={`${inputClass} min-h-10 w-24! py-1.5!`}
        >
          {seasons.map((s) => (
            <option key={s.id} value={s.seasonNumber}>
              S{s.seasonNumber}
            </option>
          ))}
        </select>
        <input
          aria-label={total != null ? `Episode (1 to ${total})` : "Episode"}
          title={total != null ? `Season ${chosen.seasonNumber} has ${total} episodes. 0 = starting this season.` : "Episode count not announced yet"}
          inputMode="numeric"
          placeholder={total != null ? `E (of ${total})` : "E"}
          value={episodeText}
          disabled={busy}
          onChange={(e) => setDraft(e.target.value)}
          className={`${inputClass} min-h-10 w-24! py-1.5!`}
        />
        <button type="submit" disabled={busy || episodeText.trim() === ""} className={`${ghostButtonClass} min-h-10`}>
          {busy ? "Saving…" : "Set"}
        </button>
      </form>

      <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
        <button
          type="button"
          disabled={busy}
          onClick={() => void run(planFinished(seasons), true)}
          className="min-h-10 text-xs font-medium text-lavender underline-offset-2 hover:underline disabled:opacity-40 sm:min-h-8"
        >
          Finished the show
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void run(planNotStarted(seasons))}
          className="min-h-10 text-xs font-medium text-lavender underline-offset-2 hover:underline disabled:opacity-40 sm:min-h-8"
        >
          Haven&apos;t started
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

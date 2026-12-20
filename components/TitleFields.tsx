"use client";

import { useState, type KeyboardEvent } from "react";
import type { Verdict, WatchStatus } from "@/lib/types";
import type { TitleEdits } from "@/lib/db";
import { PRESET_GENRES } from "@/lib/add-title";
import { STATUS_LABELS, VERDICT_LABELS } from "@/lib/library";
import { Field, inputClass, Segmented, StarPicker, textareaClass } from "./form-bits";

const STATUSES: WatchStatus[] = ["watched", "watching", "want-to-watch"];
const VERDICTS: (Verdict | null)[] = ["favorite", "liked", "didnt-like", null];

interface TitleFieldsProps {
  value: TitleEdits;
  onChange: (patch: Partial<TitleEdits>) => void;
  /** Prefix for element ids, so two forms never clash. */
  idPrefix: string;
  /** Genres to offer as chips besides the presets and the current selection. */
  extraGenres?: string[];
  disabled?: boolean;
}

/**
 * The fields shared by "Add to library" and "Edit": status, verdict, rating,
 * genres (preset chips + custom), date watched, Next up (Want to Watch only)
 * and notes.
 */
export function TitleFields({ value, onChange, idPrefix, extraGenres = [], disabled = false }: TitleFieldsProps) {
  const [customGenre, setCustomGenre] = useState("");

  const genreChoices = Array.from(new Set([...PRESET_GENRES, ...extraGenres, ...value.genres]));
  const toggleGenre = (g: string) =>
    onChange({
      genres: value.genres.includes(g) ? value.genres.filter((x) => x !== g) : [...value.genres, g],
    });
  const addCustomGenre = () => {
    const g = customGenre.trim().replace(/\s+/g, " ");
    if (!g) return;
    const existing = genreChoices.find((x) => x.toLowerCase() === g.toLowerCase());
    const name = existing ?? g;
    if (!value.genres.includes(name)) onChange({ genres: [...value.genres, name] });
    setCustomGenre("");
  };
  const onCustomKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      addCustomGenre();
    }
  };

  return (
    <>
      <Field label="Status">
        <Segmented<WatchStatus>
          label="Status"
          value={value.status}
          options={STATUSES}
          render={(s) => (s === "want-to-watch" ? "Want to Watch" : STATUS_LABELS[s])}
          onChange={(s) => onChange({ status: s })}
          disabled={disabled}
        />
      </Field>

      <Field label="Verdict">
        <Segmented<Verdict | null>
          label="Verdict"
          value={value.verdict}
          options={VERDICTS}
          render={(v) => (v ? VERDICT_LABELS[v] : "None")}
          onChange={(v) => onChange({ verdict: v })}
          disabled={disabled}
        />
      </Field>

      <Field label="Rating">
        <StarPicker value={value.rating} onChange={(r) => onChange({ rating: r })} />
      </Field>

      <Field label="Genres">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Genres">
          {genreChoices.map((g) => {
            const on = value.genres.includes(g);
            return (
              <button
                key={g}
                type="button"
                aria-pressed={on}
                onClick={() => toggleGenre(g)}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-lavender ${
                  on ? "bg-lavender text-plum" : "bg-mauve/15 text-mauve hover:bg-mauve/25 hover:text-ink"
                }`}
              >
                {g}
              </button>
            );
          })}
        </div>
        <div className="mt-2 flex gap-2">
          <label className="sr-only" htmlFor={`${idPrefix}-custom-genre`}>
            Custom genre
          </label>
          <input
            id={`${idPrefix}-custom-genre`}
            value={customGenre}
            onChange={(e) => setCustomGenre(e.target.value)}
            onKeyDown={onCustomKey}
            placeholder="Add a custom genre"
            className={`${inputClass} flex-1`}
            disabled={disabled}
          />
          <button
            type="button"
            onClick={addCustomGenre}
            disabled={disabled}
            className="rounded-full px-4 text-sm font-medium text-lavender ring-1 ring-inset ring-lavender/40 hover:bg-lavender/10"
          >
            Add
          </button>
        </div>
      </Field>

      {value.status !== "want-to-watch" && (
        <Field label="Date watched" htmlFor={`${idPrefix}-date`}>
          <input
            id={`${idPrefix}-date`}
            type="date"
            value={value.dateWatched ?? ""}
            onChange={(e) => onChange({ dateWatched: e.target.value || null })}
            className={`${inputClass} w-full sm:w-56`}
            disabled={disabled}
          />
        </Field>
      )}

      {value.status === "want-to-watch" && (
        <label className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl bg-plum/60 px-4 py-3">
          <span>
            <span className="block text-sm font-medium text-ink">Next up</span>
            <span className="block text-xs text-mauve">Pin to the top of Want to Watch.</span>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={value.nextUp}
            onChange={(e) => onChange({ nextUp: e.target.checked })}
            className="h-5 w-5 accent-[#b8a7e8]"
            disabled={disabled}
          />
        </label>
      )}

      <Field label="My notes" htmlFor={`${idPrefix}-notes`}>
        <textarea
          id={`${idPrefix}-notes`}
          value={value.notes}
          onChange={(e) => onChange({ notes: e.target.value })}
          rows={3}
          placeholder="What did you think?"
          className={textareaClass}
          disabled={disabled}
        />
      </Field>
    </>
  );
}

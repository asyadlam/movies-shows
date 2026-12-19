"use client";

import { useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import type { TitleKind, Verdict, WatchStatus } from "@/lib/types";
import { SOURCE_LABELS, type SeasonDraft } from "@/lib/search";
import { parseYear, PRESET_GENRES, type TitleDraft } from "@/lib/add-title";
import { STATUS_LABELS, VERDICT_LABELS } from "@/lib/library";
import { Poster } from "./Poster";
import { KindLabel } from "./badges";
import { useShowSeasons } from "./useShowSeasons";

interface AddTitleFormProps {
  initialDraft: TitleDraft;
  mode: "result" | "manual";
  alreadyInLibrary: boolean;
  onBack: () => void;
  onSave: (draft: TitleDraft, seasons: SeasonDraft[]) => void;
}

const STATUSES: WatchStatus[] = ["watched", "watching", "want-to-watch"];
const VERDICTS: (Verdict | null)[] = ["favorite", "liked", "didnt-like", null];

export function AddTitleForm({ initialDraft, mode, alreadyInLibrary, onBack, onSave }: AddTitleFormProps) {
  const [draft, setDraft] = useState<TitleDraft>(initialDraft);
  const [yearText, setYearText] = useState(initialDraft.year ? String(initialDraft.year) : "");
  const [customGenre, setCustomGenre] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const isManual = mode === "manual";
  const tvmazeId =
    draft.kind === "tv" && draft.externalSource === "tvmaze" ? draft.externalId : null;
  const { view: seasonsView, retry: retrySeasons } = useShowSeasons(tvmazeId);

  const update = <K extends keyof TitleDraft>(key: K, value: TitleDraft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  const genreChoices = Array.from(new Set([...PRESET_GENRES, ...initialDraft.genres, ...draft.genres]));
  const toggleGenre = (g: string) =>
    update("genres", draft.genres.includes(g) ? draft.genres.filter((x) => x !== g) : [...draft.genres, g]);
  const addCustomGenre = () => {
    const g = customGenre.trim().replace(/\s+/g, " ");
    if (!g) return;
    const existing = genreChoices.find((x) => x.toLowerCase() === g.toLowerCase());
    const name = existing ?? g;
    if (!draft.genres.includes(name)) update("genres", [...draft.genres, name]);
    setCustomGenre("");
  };
  const onCustomKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      addCustomGenre();
    }
  };

  const titleMissing = draft.title.trim().length === 0;
  const yearInvalid = isManual && yearText.trim() !== "" && parseYear(yearText) === null;
  const seasonsLoading = seasonsView.status === "loading";

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (alreadyInLibrary || titleMissing || yearInvalid || seasonsLoading) return;
    const finalDraft: TitleDraft = { ...draft, year: isManual ? parseYear(yearText) : draft.year };
    onSave(finalDraft, seasonsView.status === "done" ? seasonsView.seasons : []);
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5 p-5 pt-3 sm:p-7" noValidate>
      <div className="pr-10">
        <button
          type="button"
          onClick={onBack}
          className="mb-2 text-sm font-medium text-lavender hover:underline"
        >
          ← {isManual ? "Back to search" : "Back to results"}
        </button>
        <h2 id="add-title-heading" className="text-2xl font-semibold text-ink">
          {isManual ? "Add manually" : "Add to library"}
        </h2>
      </div>

      {isManual ? (
        <div className="grid gap-4 sm:grid-cols-[1fr_auto_8rem]">
          <Field label="Title" htmlFor="add-title">
            <input
              id="add-title"
              value={draft.title}
              onChange={(e) => update("title", e.target.value)}
              className={inputClass}
              placeholder="Title"
              aria-invalid={submitted && titleMissing}
              autoFocus
            />
            {submitted && titleMissing && <FieldError>Enter a title.</FieldError>}
          </Field>
          <Field label="Kind">
            <Segmented<TitleKind>
              label="Kind"
              value={draft.kind}
              options={["movie", "tv"]}
              render={(k) => (k === "movie" ? "Movie" : "TV")}
              onChange={(k) => update("kind", k)}
            />
          </Field>
          <Field label="Year" htmlFor="add-year">
            <input
              id="add-year"
              inputMode="numeric"
              value={yearText}
              onChange={(e) => setYearText(e.target.value)}
              className={inputClass}
              placeholder="YYYY"
              aria-invalid={yearInvalid}
            />
            {yearInvalid && <FieldError>Use a 4-digit year, or leave blank.</FieldError>}
          </Field>
        </div>
      ) : (
        <div className="flex gap-4">
          <div className="w-24 shrink-0">
            <Poster src={draft.posterUrl} title={draft.title} sizes="96px" />
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <KindLabel kind={draft.kind} />
              {draft.year != null && <span className="text-xs text-mauve">· {draft.year}</span>}
              {draft.externalSource !== "manual" && (
                <span className="text-[11px] text-mauve/70">
                  via {SOURCE_LABELS[draft.externalSource]}
                </span>
              )}
            </div>
            <p className="text-lg font-semibold text-ink">{draft.title}</p>
            {draft.summary && <p className="line-clamp-3 text-sm text-ink/80">{draft.summary}</p>}
          </div>
        </div>
      )}

      {alreadyInLibrary && (
        <p role="alert" className="rounded-2xl bg-lavender/10 px-4 py-2.5 text-sm text-lavender">
          This title is already in your library.
        </p>
      )}

      <Field label="Status">
        <Segmented<WatchStatus>
          label="Status"
          value={draft.status}
          options={STATUSES}
          render={(s) => (s === "want-to-watch" ? "Want to Watch" : STATUS_LABELS[s])}
          onChange={(s) => update("status", s)}
        />
      </Field>

      <Field label="Verdict">
        <Segmented<Verdict | null>
          label="Verdict"
          value={draft.verdict}
          options={VERDICTS}
          render={(v) => (v ? VERDICT_LABELS[v] : "None")}
          onChange={(v) => update("verdict", v)}
        />
      </Field>

      <Field label="Rating">
        <StarPicker value={draft.rating} onChange={(r) => update("rating", r)} />
      </Field>

      <Field label="Genres">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Genres">
          {genreChoices.map((g) => {
            const on = draft.genres.includes(g);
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
          <label className="sr-only" htmlFor="add-custom-genre">
            Custom genre
          </label>
          <input
            id="add-custom-genre"
            value={customGenre}
            onChange={(e) => setCustomGenre(e.target.value)}
            onKeyDown={onCustomKey}
            placeholder="Add a custom genre"
            className={`${inputClass} flex-1`}
          />
          <button
            type="button"
            onClick={addCustomGenre}
            className="rounded-full px-4 text-sm font-medium text-lavender ring-1 ring-inset ring-lavender/40 hover:bg-lavender/10"
          >
            Add
          </button>
        </div>
      </Field>

      {draft.status !== "want-to-watch" && (
        <Field label="Date watched" htmlFor="add-date">
          <input
            id="add-date"
            type="date"
            value={draft.dateWatched ?? ""}
            onChange={(e) => update("dateWatched", e.target.value || null)}
            className={`${inputClass} w-full sm:w-56`}
          />
        </Field>
      )}

      {draft.status === "want-to-watch" && (
        <label className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl bg-plum/60 px-4 py-3">
          <span>
            <span className="block text-sm font-medium text-ink">Next up</span>
            <span className="block text-xs text-mauve">Pin to the top of Want to Watch.</span>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={draft.nextUp}
            onChange={(e) => update("nextUp", e.target.checked)}
            className="h-5 w-5 accent-[#b8a7e8]"
          />
        </label>
      )}

      <Field label="My notes" htmlFor="add-notes">
        <textarea
          id="add-notes"
          value={draft.notes}
          onChange={(e) => update("notes", e.target.value)}
          rows={3}
          placeholder="What did you think?"
          className={textareaClass}
        />
      </Field>

      {tvmazeId && <SeasonsPreview view={seasonsView} onRetry={retrySeasons} />}

      <div className="flex flex-col gap-3 border-t border-white/5 pt-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-mauve">
          Preview: adds aren&apos;t saved yet — accounts arrive in Milestone 3.
        </p>
        <button
          type="submit"
          disabled={alreadyInLibrary || seasonsLoading}
          className="shrink-0 rounded-full bg-lavender px-5 py-2.5 text-sm font-semibold text-plum transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {seasonsLoading ? "Loading seasons…" : "Add to library"}
        </button>
      </div>
    </form>
  );
}

const fieldBase =
  "w-full bg-plum px-4 py-2.5 text-sm text-ink placeholder:text-mauve/60 outline-none ring-1 ring-mauve/20 focus:ring-lavender/70";
const inputClass = `${fieldBase} rounded-full`;
const textareaClass = `${fieldBase} resize-y rounded-2xl`;

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      {htmlFor ? (
        <label htmlFor={htmlFor} className="text-xs font-medium text-mauve">
          {label}
        </label>
      ) : (
        <span className="text-xs font-medium text-mauve">{label}</span>
      )}
      {children}
    </div>
  );
}

function FieldError({ children }: { children: ReactNode }) {
  return <span className="text-xs text-[#f3a8b8]">{children}</span>;
}

function Segmented<T>({
  label,
  value,
  options,
  render,
  onChange,
}: {
  label: string;
  value: T;
  options: T[];
  render: (v: T) => string;
  onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1 rounded-3xl bg-plum p-1 sm:rounded-full">
      {options.map((opt) => {
        const on = opt === value;
        return (
          <button
            key={String(opt)}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(opt)}
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-lavender ${
              on ? "bg-lavender text-plum" : "text-mauve hover:text-ink"
            }`}
          >
            {render(opt)}
          </button>
        );
      })}
    </div>
  );
}

function StarPicker({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  return (
    <div className="flex items-center gap-1" role="radiogroup" aria-label="Star rating">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} star${n === 1 ? "" : "s"}`}
          onClick={() => onChange(value === n ? null : n)}
          className={`text-2xl leading-none transition hover:scale-110 ${
            value != null && n <= value ? "text-lavender" : "text-mauve/35"
          }`}
        >
          ★
        </button>
      ))}
      <button
        type="button"
        onClick={() => onChange(null)}
        className="ml-2 text-xs text-mauve hover:text-ink"
      >
        {value == null ? "No rating" : "Clear"}
      </button>
    </div>
  );
}

function SeasonsPreview({
  view,
  onRetry,
}: {
  view: ReturnType<typeof useShowSeasons>["view"];
  onRetry: () => void;
}) {
  return (
    <section aria-label="Seasons to track" className="rounded-2xl bg-plum/60 p-4">
      <h3 className="text-sm font-semibold text-ink">Seasons to track</h3>
      {view.status === "loading" && (
        <p role="status" className="mt-2 text-sm text-mauve">
          Loading seasons from TVMaze…
        </p>
      )}
      {view.status === "error" && (
        <div className="mt-2 text-sm">
          <p className="text-ink/90">{view.error} You can still add the show without seasons.</p>
          <button type="button" onClick={onRetry} className="mt-1 font-medium text-lavender hover:underline">
            Try again
          </button>
        </div>
      )}
      {view.status === "done" &&
        (view.seasons.length === 0 ? (
          <p className="mt-2 text-sm text-mauve">TVMaze has no season data for this show yet.</p>
        ) : (
          <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
            {view.seasons.map((s) => (
              <li key={s.seasonNumber} className="flex items-center justify-between rounded-xl bg-surface px-3 py-2 text-sm">
                <span className="font-medium text-ink">Season {s.seasonNumber}</span>
                <span className="text-xs text-mauve">
                  {s.episodesTotal == null ? "Episodes not announced" : `${s.episodesTotal} episodes`}
                </span>
              </li>
            ))}
          </ul>
        ))}
    </section>
  );
}

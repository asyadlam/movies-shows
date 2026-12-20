"use client";

import { useState, type FormEvent } from "react";
import type { TitleKind } from "@/lib/types";
import { SOURCE_LABELS, type SeasonDraft } from "@/lib/search";
import { parseYear, type TitleDraft } from "@/lib/add-title";
import { Poster } from "./Poster";
import { KindLabel } from "./badges";
import { Field, FieldError, inputClass, Notice, Segmented } from "./form-bits";
import { TitleFields } from "./TitleFields";
import { useShowSeasons } from "./useShowSeasons";

interface AddTitleFormProps {
  initialDraft: TitleDraft;
  mode: "result" | "manual";
  alreadyInLibrary: boolean;
  /** A save is in flight: the form is disabled. */
  saving?: boolean;
  /** Readable error from the last failed save (nothing was added). */
  saveError?: string | null;
  onBack: () => void;
  onSave: (draft: TitleDraft, seasons: SeasonDraft[]) => void;
}

export function AddTitleForm({
  initialDraft,
  mode,
  alreadyInLibrary,
  saving = false,
  saveError = null,
  onBack,
  onSave,
}: AddTitleFormProps) {
  const [draft, setDraft] = useState<TitleDraft>(initialDraft);
  const [yearText, setYearText] = useState(initialDraft.year ? String(initialDraft.year) : "");
  const [submitted, setSubmitted] = useState(false);

  const isManual = mode === "manual";
  const tvmazeId =
    draft.kind === "tv" && draft.externalSource === "tvmaze" ? draft.externalId : null;
  const { view: seasonsView, retry: retrySeasons } = useShowSeasons(tvmazeId);

  const update = <K extends keyof TitleDraft>(key: K, value: TitleDraft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  const titleMissing = draft.title.trim().length === 0;
  const yearInvalid = isManual && yearText.trim() !== "" && parseYear(yearText) === null;
  const seasonsLoading = seasonsView.status === "loading";

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (saving || alreadyInLibrary || titleMissing || yearInvalid || seasonsLoading) return;
    const finalDraft: TitleDraft = { ...draft, year: isManual ? parseYear(yearText) : draft.year };
    onSave(finalDraft, seasonsView.status === "done" ? seasonsView.seasons : []);
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5 p-5 pt-3 sm:p-7" noValidate>
      <div className="pr-10">
        <button
          type="button"
          onClick={onBack}
          disabled={saving}
          className="mb-2 text-sm font-medium text-lavender hover:underline disabled:opacity-50"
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

      <TitleFields
        idPrefix="add"
        value={draft}
        onChange={(patch) => setDraft((d) => ({ ...d, ...patch }))}
        extraGenres={initialDraft.genres}
        disabled={saving}
      />

      {tvmazeId && <SeasonsPreview view={seasonsView} onRetry={retrySeasons} />}

      {saveError && <Notice>{saveError}</Notice>}

      <div className="flex flex-col gap-3 border-t border-white/5 pt-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-mauve">Saved to your account.</p>
        <button
          type="submit"
          disabled={alreadyInLibrary || seasonsLoading || saving}
          className="shrink-0 rounded-full bg-lavender px-5 py-2.5 text-sm font-semibold text-plum transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving ? "Saving…" : seasonsLoading ? "Loading seasons…" : "Add to library"}
        </button>
      </div>
    </form>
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

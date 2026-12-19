"use client";

import type { Season, Title } from "@/lib/types";
import { formatDate, seasonPercent, STATUS_LABELS } from "@/lib/library";
import { Poster } from "./Poster";
import { Sheet } from "./Sheet";
import { GenreChip, KindLabel, NextUpPin, StarRating, VerdictBadge } from "./badges";

interface DetailModalProps {
  title: Title;
  seasons: Season[];
  onClose: () => void;
}

/**
 * Title detail view, shown in the shared Sheet (bottom sheet on phones,
 * centered modal on desktop; closes on Escape or backdrop tap).
 */
export function DetailModal({ title, seasons, onClose }: DetailModalProps) {
  const headingId = `detail-${title.id}`;
  const watchedOn = formatDate(title.dateWatched);

  return (
    <Sheet labelledBy={headingId} onClose={onClose}>
      <div className="grid gap-6 p-5 pt-3 sm:grid-cols-[minmax(0,240px)_1fr] sm:p-7">
        <div className="mx-auto w-48 sm:w-full">
          <Poster src={title.posterUrl} title={title.title} sizes="(min-width: 640px) 240px, 192px" priority />
          {title.posterSource && (
            <p className="mt-2 text-center text-[11px] text-mauve/80">
              Poster: {title.posterSource}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <KindLabel kind={title.kind} />
              {title.year != null && <span className="text-xs text-mauve">· {title.year}</span>}
              {title.nextUp && <NextUpPin />}
            </div>
            <h2 id={headingId} className="mt-1 pr-10 text-2xl font-semibold text-ink sm:text-3xl">
              {title.title}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-plum px-3 py-1 text-xs font-medium text-ink">
              {STATUS_LABELS[title.status]}
            </span>
            <VerdictBadge verdict={title.verdict} />
            <StarRating rating={title.rating} size="md" />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {title.genres.map((g) => (
              <GenreChip key={g} genre={g} />
            ))}
          </div>

          <p className="text-sm leading-relaxed text-ink/90">{title.summary}</p>

          <dl className="grid gap-3 text-sm">
            <div>
              <dt className="text-xs text-mauve">Date watched</dt>
              <dd className="text-ink">{watchedOn ?? "Not yet"}</dd>
            </div>
            {title.notes && (
              <div>
                <dt className="text-xs text-mauve">My notes</dt>
                <dd className="rounded-2xl bg-plum/60 p-3 text-ink/90">{title.notes}</dd>
              </div>
            )}
          </dl>
        </div>
      </div>

      {title.kind === "tv" && seasons.length > 0 && (
        <section className="border-t border-white/5 p-5 sm:p-7" aria-label="Seasons">
          <h3 className="mb-3 text-sm font-semibold text-ink">Seasons</h3>
          <ul className="grid gap-3">
            {seasons.map((s) => (
              <SeasonRow key={s.id} season={s} />
            ))}
          </ul>
        </section>
      )}
    </Sheet>
  );
}

function SeasonRow({ season }: { season: Season }) {
  const pct = seasonPercent(season);
  const total = season.episodesTotal == null ? "?" : String(season.episodesTotal);
  const state = season.watched
    ? "Watched"
    : season.episodesWatched > 0
      ? "In progress"
      : season.episodesTotal == null
        ? "Upcoming"
        : "Not started";

  return (
    <li className="rounded-2xl bg-plum/60 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-ink">Season {season.seasonNumber}</span>
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
              season.watched ? "bg-lavender/20 text-lavender" : "bg-mauve/15 text-mauve"
            }`}
          >
            {state}
          </span>
        </div>
        <VerdictBadge verdict={season.verdict} />
      </div>
      <div className="mt-2 flex items-center gap-3">
        <div
          className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          aria-label={`Season ${season.seasonNumber} progress`}
        >
          <div className="h-full rounded-full bg-lavender" style={{ width: `${pct}%` }} />
        </div>
        <span className="w-24 shrink-0 text-right text-xs text-mauve">
          {season.episodesWatched} / {total} eps
        </span>
      </div>
      {season.episodesTotal == null && (
        <p className="mt-1.5 text-xs text-mauve/80">Episode count not announced yet.</p>
      )}
      {season.note && <p className="mt-1.5 text-xs text-ink/80">{season.note}</p>}
    </li>
  );
}

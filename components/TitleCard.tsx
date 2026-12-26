import type { Season, Title } from "@/lib/types";
import { distinctOriginalTitle, languageName, languageTag } from "@/lib/language";
import { cardProgressLine, seasonDots } from "@/lib/season-view";
import { Poster } from "./Poster";
import type { WatchStatus } from "@/lib/types";
import { QuickStatusButtons } from "./QuickStatus";
import { GenreChip, KindLabel, NextUpPin, StarRating, StatusLabel, VerdictBadge } from "./badges";

interface TitleCardProps {
  title: Title;
  seasons: Season[];
  onOpen: (id: string) => void;
  /** Signed in only: enables the one-tap status buttons under the card. */
  onQuickStatus?: (title: Title, next: WatchStatus) => void;
  quickBusy?: boolean;
  /** e.g. "New season Mar 2027" / "New episodes" (signed in, tracked shows only). */
  upcomingBadge?: string | null;
}

export function TitleCard({ title, seasons, onOpen, onQuickStatus, quickBusy = false, upcomingBadge = null }: TitleCardProps) {
  const progress = title.kind === "tv" ? cardProgressLine(title.status, seasons) : null
  const dots = title.kind === "tv" ? seasonDots(seasons) : [];

  return (
    <div className="group flex h-full flex-col rounded-3xl bg-surface p-2.5 transition hover:-translate-y-0.5 hover:bg-surface-2">
    <button
      type="button"
      onClick={() => onOpen(title.id)}
      className="flex w-full flex-1 flex-col rounded-2xl text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lavender"
      aria-label={`Open details for ${title.title}`}
    >
      <div className="relative">
        <Poster
          src={title.posterUrl}
          title={title.title}
          sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
        />
        {title.nextUp && <NextUpPin className="absolute left-2 top-2" />}
        {upcomingBadge && (
          <span
            data-testid="upcoming-badge"
            className="absolute bottom-2 left-2 right-2 rounded-full bg-plum/90 px-2.5 py-1 text-center text-[11px] font-semibold text-lavender ring-1 ring-inset ring-lavender/40"
          >
            {upcomingBadge}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-1.5 px-1.5 pb-1 pt-3">
        <div className="flex items-center gap-2">
          <KindLabel kind={title.kind} />
          {title.year != null && <span className="text-xs text-mauve">· {title.year}</span>}
          {languageTag(title.originalLanguage) && (
            <span
              data-testid="language-tag"
              title={languageName(title.originalLanguage) ?? undefined}
              className="rounded px-1.5 text-[10px] font-semibold tracking-wide text-mauve ring-1 ring-inset ring-mauve/40"
            >
              {languageTag(title.originalLanguage)}
            </span>
          )}
        </div>
        <h3 className="text-sm font-semibold leading-snug text-ink sm:text-base">{title.title}</h3>
        {distinctOriginalTitle(title) && (
          <p className="-mt-1 text-xs text-mauve/80" data-testid="original-title">
            {distinctOriginalTitle(title)}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <StatusLabel status={title.status} />
          <StarRating rating={title.rating} />
        </div>
        {progress && <p className="text-xs font-medium text-lavender/90">{progress}</p>}
        {dots.length > 1 && (
          <div className="flex flex-wrap gap-1" aria-hidden="true" data-testid="season-dots">
            {dots.map((d) => (
              <span
                key={d.seasonNumber}
                className={`h-2 w-2 rounded-full ${
                  d.state === "complete"
                    ? "bg-lavender"
                    : d.state === "in-progress"
                      ? "bg-gradient-to-r from-lavender from-50% to-transparent to-50% ring-1 ring-inset ring-lavender"
                      : "ring-1 ring-inset ring-mauve/60"
                }`}
              />
            ))}
          </div>
        )}
        {title.verdict && (
          <div className="flex flex-wrap gap-1">
            <VerdictBadge verdict={title.verdict} />
          </div>
        )}
        <div className="mt-auto flex flex-wrap gap-1 pt-1">
          {title.genres.map((g) => (
            <GenreChip key={g} genre={g} />
          ))}
        </div>
      </div>
    </button>
    {onQuickStatus && title.status !== "watched" && (
      <QuickStatusButtons
        status={title.status}
        busy={quickBusy}
        onChange={(next) => onQuickStatus(title, next)}
        className="flex-col px-1.5 pb-1 pt-2"
      />
    )}
    </div>
  );
}

import type { Season, Title } from "@/lib/types";
import { seasonsPositionLabel } from "@/lib/position";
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
}

export function TitleCard({ title, seasons, onOpen, onQuickStatus, quickBusy = false }: TitleCardProps) {
  const progress = title.kind === "tv" ? seasonsPositionLabel(seasons) : null;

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
      </div>

      <div className="flex flex-1 flex-col gap-1.5 px-1.5 pb-1 pt-3">
        <div className="flex items-center gap-2">
          <KindLabel kind={title.kind} />
          {title.year != null && <span className="text-xs text-mauve">· {title.year}</span>}
        </div>
        <h3 className="text-sm font-semibold leading-snug text-ink sm:text-base">{title.title}</h3>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <StatusLabel status={title.status} />
          <StarRating rating={title.rating} />
        </div>
        {progress && <p className="text-xs font-medium text-lavender/90">{progress}</p>}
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

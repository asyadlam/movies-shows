import type { Season, Title } from "@/lib/types";
import { seasonProgressLine } from "@/lib/library";
import { Poster } from "./Poster";
import { GenreChip, KindLabel, NextUpPin, StarRating, StatusLabel, VerdictBadge } from "./badges";

interface TitleCardProps {
  title: Title;
  seasons: Season[];
  onOpen: (id: string) => void;
}

export function TitleCard({ title, seasons, onOpen }: TitleCardProps) {
  const progress = title.kind === "tv" ? seasonProgressLine(seasons) : null;

  return (
    <button
      type="button"
      onClick={() => onOpen(title.id)}
      className="group flex h-full w-full flex-col rounded-3xl bg-surface p-2.5 text-left transition hover:-translate-y-0.5 hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lavender"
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
  );
}

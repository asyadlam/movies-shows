import type { TitleKind, Verdict, WatchStatus } from "@/lib/types";
import { STATUS_LABELS, VERDICT_LABELS } from "@/lib/library";

const VERDICT_STYLES: Record<Verdict, string> = {
  favorite: "bg-lavender text-plum",
  liked: "bg-lavender/20 text-lavender ring-1 ring-inset ring-lavender/40",
  "didnt-like": "bg-transparent text-mauve ring-1 ring-inset ring-mauve/50",
};

export function VerdictBadge({ verdict }: { verdict: Verdict | null }) {
  if (!verdict) return null;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${VERDICT_STYLES[verdict]}`}
    >
      {verdict === "favorite" && <span aria-hidden="true">♥</span>}
      {VERDICT_LABELS[verdict]}
    </span>
  );
}

export function KindLabel({ kind }: { kind: TitleKind }) {
  return (
    <span className="text-[11px] font-semibold uppercase tracking-wider text-lavender/80">
      {kind === "movie" ? "Movie" : "TV"}
    </span>
  );
}

export function StatusLabel({ status }: { status: WatchStatus }) {
  return <span className="text-xs text-mauve">{STATUS_LABELS[status]}</span>;
}

export function StarRating({ rating, size = "sm" }: { rating: number | null; size?: "sm" | "md" }) {
  if (rating == null) return null;
  const text = size === "md" ? "text-base" : "text-xs";
  return (
    <span className={`inline-flex items-center ${text}`} aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} aria-hidden="true" className={n <= rating ? "text-lavender" : "text-mauve/35"}>
          ★
        </span>
      ))}
    </span>
  );
}

export function GenreChip({ genre }: { genre: string }) {
  return (
    <span className="rounded-full bg-mauve/15 px-2 py-0.5 text-[11px] text-mauve">{genre}</span>
  );
}

export function NextUpPin({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full bg-lavender px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-plum shadow-lg shadow-black/30 ${className}`}
    >
      <svg viewBox="0 0 16 16" className="h-3 w-3" fill="currentColor" aria-hidden="true">
        <path d="M10.5 1.5 14.5 5.5l-2 .5-2.8 2.8.3 3.2-1.5 1.5-2.6-2.6L2.5 14.3l-.8-.8 3.4-3.4L2.5 7.5 4 6l3.2.3L10 3.5l.5-2Z" />
      </svg>
      Next up
    </span>
  );
}

export function DemoBadge() {
  return (
    <span className="inline-flex items-center rounded-full bg-lavender/15 px-3 py-1 text-xs font-semibold text-lavender ring-1 ring-inset ring-lavender/40">
      Demo library
    </span>
  );
}

/** Prominent Movie / TV series pill (same look as the search results). */
export function KindPill({ kind }: { kind: TitleKind }) {
  return kind === "movie" ? (
    <span className="rounded-md bg-lavender px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-plum">
      Movie
    </span>
  ) : (
    <span className="rounded-md px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-lavender ring-1 ring-inset ring-lavender/70">
      TV series
    </span>
  );
}

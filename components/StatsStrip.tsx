import type { LibraryStats } from "@/lib/library";

type CountKey = Exclude<keyof LibraryStats, "averageRating" | "watchedThisYear">;

const ITEMS: { key: CountKey; label: string }[] = [
  { key: "titles", label: "Titles" },
  { key: "moviesWatched", label: "Movies watched" },
  { key: "tvShows", label: "TV shows" },
  { key: "favorites", label: "Favorites" },
  { key: "seasonsCompleted", label: "Seasons completed" },
  { key: "wantToWatch", label: "Want to watch" },
];

export function StatsStrip({ stats }: { stats: LibraryStats }) {
  const cell = "rounded-2xl bg-surface px-4 py-3";
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {ITEMS.map(({ key, label }) => (
        <div key={key} className={cell}>
          <dt className="text-xs text-mauve">{label}</dt>
          <dd className="mt-1 text-2xl font-semibold text-ink">{stats[key]}</dd>
        </div>
      ))}
      <div className={cell}>
        <dt className="text-xs text-mauve">Average rating</dt>
        <dd className="mt-1 text-2xl font-semibold text-ink" data-testid="stat-average-rating">
          {stats.averageRating == null ? "—" : stats.averageRating.toFixed(1)}
          {stats.averageRating != null && <span className="ml-1 text-sm text-lavender">★</span>}
        </dd>
      </div>
      <div className={cell}>
        <dt className="text-xs text-mauve">Watched this year</dt>
        <dd className="mt-1 text-2xl font-semibold text-ink" data-testid="stat-watched-this-year">
          {stats.watchedThisYear ?? "—"}
        </dd>
      </div>
    </dl>
  );
}

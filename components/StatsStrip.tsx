import type { LibraryStats } from "@/lib/library";

const ITEMS: { key: keyof LibraryStats; label: string }[] = [
  { key: "titles", label: "Titles" },
  { key: "moviesWatched", label: "Movies watched" },
  { key: "tvShows", label: "TV shows" },
  { key: "favorites", label: "Favorites" },
  { key: "seasonsCompleted", label: "Seasons completed" },
  { key: "wantToWatch", label: "Want to watch" },
];

export function StatsStrip({ stats }: { stats: LibraryStats }) {
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      {ITEMS.map(({ key, label }) => (
        <div key={key} className="rounded-2xl bg-surface px-4 py-3">
          <dt className="text-xs text-mauve">{label}</dt>
          <dd className="mt-1 text-2xl font-semibold text-ink">{stats[key]}</dd>
        </div>
      ))}
    </dl>
  );
}

import { Library } from "@/components/Library";
import { StatsStrip } from "@/components/StatsStrip";
import { DemoBadge } from "@/components/badges";
import { demoSeasons, demoTitles } from "@/lib/demo-data";
import { computeStats } from "@/lib/library";

export default function Home() {
  // Milestone 1: everything below is rendered from DEMO DATA (lib/demo-data.ts).
  const stats = computeStats(demoTitles, demoSeasons);

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
      <header className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            Movies &amp; Shows Tracker
          </h1>
          <DemoBadge />
        </div>
        <p
          role="note"
          className="rounded-2xl bg-lavender/10 px-4 py-3 text-sm text-ink/90 ring-1 ring-inset ring-lavender/25"
        >
          <strong className="font-semibold text-lavender">This is sample demo data.</strong>{" "}
          Ratings, notes and progress are made up to show the design. Sign-in and a personal
          library arrive in a later milestone.
        </p>
      </header>

      <StatsStrip stats={stats} />

      <Library titles={demoTitles} seasons={demoSeasons} />

      <footer className="pt-6 text-center text-xs text-mauve/80">
        Demo library · Posters from TVMaze and Wikimedia, credited on each title.
      </footer>
    </main>
  );
}

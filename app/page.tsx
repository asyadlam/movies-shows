import { TrackerApp } from "@/components/TrackerApp";
import { demoSeasons, demoTitles } from "@/lib/demo-data";

export default function Home() {
  // Signed-out visitors see the labeled DEMO DATA (lib/demo-data.ts), read-only.
  // Signed-in users see their own library from Supabase (Milestone 3); the demo
  // data is never written to any account.
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
      <TrackerApp initialTitles={demoTitles} initialSeasons={demoSeasons} />

      <footer className="flex flex-col items-center gap-2 pt-6 text-center text-xs text-mauve/80">
        <p>Posters from TMDB, TVMaze and Wikimedia, credited on each title.</p>
        <p>
          Movie data and posters from{" "}
          <a
            href="https://www.themoviedb.org/"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-lavender hover:underline"
          >
            TMDB
          </a>
          . This product uses the TMDB API but is not endorsed or certified by TMDB. TV data from{" "}
          <a
            href="https://www.tvmaze.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-lavender hover:underline"
          >
            TVMaze
          </a>
          .
        </p>
      </footer>
    </main>
  );
}

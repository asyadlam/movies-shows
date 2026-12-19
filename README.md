# Movies & Shows Tracker

A personal website for tracking the movies and TV shows I've watched and want to watch: verdicts, star ratings, notes, and per-season progress for TV.

> **Current status: Milestone 1 — demo only.** The site shows a "Demo library" filled with clearly labeled sample data so the design can be judged before real data and accounts exist. There is no sign-in, no database, and no live search yet.

## Stack

- [Next.js](https://nextjs.org) (App Router) + TypeScript
- Tailwind CSS v4
- `next/image` for posters, with an allow-list of poster hosts
- npm

## What's in Milestone 1

- Header with a **Demo library** badge and a banner explaining the data is sample-only
- Stats strip: Titles, Movies watched, TV shows, Favorites, Seasons completed, Want to watch
- Tabs: All / Movies / TV Shows / Want to Watch (titles flagged **Next up** float to the top of Want to Watch)
- Genre chips derived from the data, a library search (title, notes, genres; accent-insensitive), and sort (Recently added, Title A–Z, Highest rated, Year)
- Responsive poster grid: 2 columns on phones, 3 on tablets, 4 on desktop
- Detail view: a modal on desktop, a bottom sheet on phones (closes on Escape or backdrop tap), with per-season progress for TV
- A poster component with a designed gradient fallback, so a failed image never shows as broken

## Architecture

```
app/
  layout.tsx        Root layout (metadata, theme)
  page.tsx          Homepage: header, demo banner, stats, library (prerendered)
  globals.css       Tailwind + soft purple palette tokens
  icon.svg          Favicon
components/
  Library.tsx       Tabs, search, sort, genre chips, grid (client component)
  TitleCard.tsx     Poster card
  DetailModal.tsx   Detail modal / bottom sheet with season list
  Poster.tsx        next/image wrapper with gradient placeholder fallback
  StatsStrip.tsx    Stats summary
  badges.tsx        Verdict, kind, status, stars, genre chip, Next up pin, Demo badge
lib/
  types.ts          Title and Season types, mirroring the planned database schema
  demo-data.ts      The 11 demo titles and their seasons (sample data)
  library.ts        Pure helpers: stats, filtering, searching, sorting, progress lines
```

**Demo mode now.** All data comes from `lib/demo-data.ts`. The page is static and prerenders at build time.

**Milestone 2** adds live search: movies from the iTunes Search API and TV from the TVMaze API, normalized into the same `Title` / `Season` shape.

**Milestone 3** adds Supabase: sign-in, plus `titles` and `seasons` tables protected by row-level security so each library is visible only to its owner.

### Posters

TV posters come from the TVMaze API (`static.tvmaze.com`). Movie posters are Wikimedia-hosted theatrical posters (`upload.wikimedia.org`), because the iTunes API wasn't reachable while Milestone 1 was being built. Every title records its poster's origin in `posterSource`, and the detail view shows it. Allowed image hosts are listed in `next.config.ts`.

## Run locally

Requires Node.js 20.9 or newer.

```bash
npm install
npm run dev        # development server at http://localhost:3000
```

Production build:

```bash
npm run build
npm start          # serves the production build at http://localhost:3000
npm run lint
```

No environment variables are needed for Milestone 1. `.env.example` lists the names that later milestones will use.

## Roadmap

| Milestone | Scope | Status |
| --- | --- | --- |
| 1 | Demo shelf: full layout with labeled sample data | ✅ Built |
| 2 | Live search: iTunes (movies) + TVMaze (TV), normalized into `Title` / `Season` | Planned |
| 3 | Accounts + database: Supabase auth, `titles` / `seasons` tables with row-level security | Planned |

## Privacy

- The current site holds **only sample demo data**. The ratings, notes and dates are invented and describe no real person's viewing.
- My real library will sit behind sign-in (Milestone 3), with row-level security so nobody else can read it.
- No secrets are committed. `.env*` files are git-ignored except the placeholder `.env.example`.

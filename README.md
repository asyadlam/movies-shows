# Movies & Shows Tracker

A personal website for tracking the movies and TV shows I've watched and want to watch: verdicts, star ratings, notes, and per-season progress for TV.

> **Current status: Milestone 4 is built; Milestones 2 and 3 are live and verified.**
> Milestone 4 (export, season tools, Want to Watch shortcuts, two new stats, phone polish) is implemented and unit-tested, but **has not yet been verified live** — I'll treat it as verified only after a live check on the deployed site. For the earlier milestones: search was verified on December 19, 2026, and the live two-account privacy test also **passed on December 19, 2026** (after the table-grants fix described below): each account saw only its own titles in both directions, and CRUD, import and delete persisted across reloads. Anything beyond those checks (for example password reset) is implemented but not separately verified live.
>
> Signed out, the site is the public **demo** (clearly labeled sample data; search is open, saving asks you to sign in; there is no export). Signed in, you see only your own library, loaded from and saved straight to the database. Demo data is never written to any account.

## Stack

- [Next.js](https://nextjs.org) 16 (App Router, Cache Components) + TypeScript
- Tailwind CSS v4
- `next/image` for posters, with an allow-list of poster hosts
- [Supabase](https://supabase.com) (Postgres, auth, row-level security) via `@supabase/supabase-js`, browser client only
- [TMDB](https://www.themoviedb.org/) (movies) and [TVMaze](https://www.tvmaze.com/) (TV) APIs
- Vitest for unit tests
- npm

## Features

**Milestone 1 — demo shelf**
- Header with a **Demo library** badge and a banner explaining the data is sample-only
- Stats strip: Titles, Movies watched, TV shows, Favorites, Seasons completed, Want to watch
- Tabs: All / Movies / TV Shows / Want to Watch (titles flagged **Next up** float to the top of Want to Watch). On phones the four tabs sit in a 2×2 grid, so none are cut off.
- Genre chips derived from the data, library search (title, notes, genres; accent-insensitive), and sort (Recently added, Title A–Z, Highest rated, Year)
- Responsive poster grid (2 / 3 / 4 columns) and a detail view (modal on desktop, bottom sheet on phones) with per-season progress for TV
- Poster component with a designed gradient fallback, so a missing or failed image never shows as broken

**Milestone 2 — real title search**
- **Add a title** opens a search panel (same modal / bottom-sheet pattern). Typing is debounced (~300 ms, minimum 2 characters) with loading, empty, partial-results and error states. A small note appears whenever a source returned zero results, failed, or isn't configured, so a dead upstream never looks like "no matches".
- Results show poster, title, year, a prominent Movie / TV series label, genres and source, with **All / Movies / TV** filter chips above them. Anything already in the library (same source + id) shows **In your library** and can't be added twice.
- Picking a result opens an add form pre-filled from it: status, verdict, star rating, genres (preset chips + custom genres), date watched, notes, and a Next up toggle for Want to Watch. TV results load their seasons from TVMaze so you can see what will be tracked.
- **Add manually** opens the same form blank (title, kind, year…), with no poster.
- Saved titles appear immediately in the grid, tabs, stats, filters and detail view — for this session only (see Privacy).

**Milestone 3 — accounts and a real library**
- Email + password **sign up / sign in / sign out** (and password reset) in the same modal / bottom-sheet pattern. Friendly errors for a wrong password, an already-registered email and a weak password. The session is restored on load and the UI reacts to sign-in/out without a reload; an expired session falls back to the demo with a gentle note.
- Signed in: the header shows your email and Sign out, the demo badge disappears, and the library loads **your** titles and seasons. A new account starts with a calm empty state.
- **Real CRUD:** add (from search or manually; TV seasons pre-filled), edit from the detail view (optimistic, reverts with an error if the save fails), season progress (stepper, watched toggle, per-season verdict and note), and delete behind a confirmation. If a TV title's seasons fail to save, the just-created title is removed so nothing half-saved remains. A duplicate (same source + id) shows the same "In your library" state.
- **Import JSON** (signed in): see the format below.

**Milestone 4 — a library for daily use**
- **Export** (signed in): **Export JSON** downloads your whole library in the same shape Import JSON accepts (title, kind, year, status, verdict, rating, genres, notes, dateWatched, nextUp, posterUrl, externalSource, externalId, and a `seasons` list for TV), so export then import into an empty account reproduces titles, seasons, verdicts, ratings, notes and Next up. **Export CSV** gives one row per title (`title, kind, year, status, verdict, rating, genres, dateWatched, nextUp, notes, seasons`, with seasons summarized like `S1 9/9, S2 4/10`). Files are named like `movies-shows-export-2026-12-22.json`, built in the browser from the library that is already loaded; there is no server route. The demo has no export.
- **Seasons:** "Mark season complete" / "Mark season not started" next to the stepper, **Add a season** (next number by default, optional episode total) and **Remove season** (with confirmation) for shows whose TVMaze data is incomplete, and **Refresh seasons from TVMaze** for TVMaze-sourced shows. A refresh adds missing seasons and updates changed episode totals and reports what changed ("Added Season 4", "Season 3 now has 10 episodes", or "Already up to date"); it never deletes a season and never touches progress, verdicts or notes.
- **Want to Watch:** one-tap **Start watching** and **Mark watched** on the card and in the detail view. Marking watched fills today's date if none is set, and any title leaving Want to Watch loses its Next up flag.
- **Stats:** two new tiles — average star rating (rated titles only) and titles watched this year (by date watched).
- **Phone polish:** larger tap targets for season controls, genre chips and card buttons.

### Export format notes
- JSON round-trips through Import JSON. A title's `summary` and the poster credit line are not part of the import format, so they are not exported (a re-imported title gets its poster credit from its source). Import's duplicate rules still apply: re-importing into a library that already has the titles skips them.
- CSV starts with a UTF-8 byte-order mark so Excel reads accents correctly. Text cells that begin with `=`, `+`, `-` or `@` get a leading apostrophe so spreadsheets don't run them as formulas.

## Architecture

```
app/
  page.tsx                          Homepage (prerendered): renders TrackerApp with demo data
  layout.tsx, globals.css, icon.svg Theme, palette tokens, favicon
  api/search/route.ts               GET /api/search?q=… (server only)
  api/shows/[id]/seasons/route.ts   GET /api/shows/<tvmazeId>/seasons (server only)
components/
  TrackerApp.tsx     Demo vs signed-in modes, header, "Add a title", stats, library
  useAuth.ts, useLibrary.ts   Session state; library loading + optimistic mutations (incl. season tools)
  SeasonsSection.tsx, QuickStatus.tsx, download.ts   Season list + controls, status shortcuts, file download
  AuthModal.tsx, ImportModal.tsx, TitleFields.tsx, form-bits.tsx
  Library.tsx        Tabs, search, sort, genre chips, grid
  TitleCard.tsx, DetailModal.tsx, Poster.tsx, StatsStrip.tsx, badges.tsx
  Sheet.tsx          Shared modal / bottom sheet (Escape, backdrop tap, focus return)
  AddTitleModal.tsx  Search panel and result list
  AddTitleForm.tsx   Add form (pre-filled or manual), seasons preview
  useTitleSearch.ts  Debounced client call to /api/search
  useShowSeasons.ts  Client call to /api/shows/<id>/seasons
supabase/schema.sql                 Tables, indexes, RLS policies, updated_at trigger (run once)
lib/
  supabase.ts, library-api.ts, db.ts, import.ts, auth-errors.ts   Client, queries, row mapping, import
  export.ts, seasons.ts   JSON / CSV export; TVMaze season-refresh merge
  types.ts           Title and Season types (mirror the planned database schema)
  demo-data.ts       The 11 demo titles and their seasons (sample data)
  library.ts         Pure helpers: stats, filtering, searching, sorting, progress lines
  search.ts          Pure search normalization: TMDB + TVMaze mapping, genres, dedupe, ranking,
                     per-source outcomes, seasons
  upstream.ts        Server-side upstream calls (timeouts + caching)
  tmdb-auth.ts       Server-only TMDB credentials (v4 Bearer token or v3 api_key)
scripts/
  upgrade-demo-posters.mjs  One-off: swap demo movie posters to TMDB (needs a key)
  add-title.ts       Pure helpers that turn a result + form choices into a Title and Seasons
tests/               Vitest unit tests + recorded fixtures
```

### Two-source search normalization

Two APIs with different response shapes are normalized into one `SearchResult`
(`externalSource`, `externalId`, `title`, `kind`, `year`, `posterUrl`, `genres`, `summary`).
All of this logic is pure and lives in `lib/search.ts`, so it is tested without the network.

| | Movies — TMDB | TV — TVMaze |
|---|---|---|
| Endpoint | `https://api.themoviedb.org/3/search/movie?query=<q>&include_adult=false&language=en-US&page=1` | `https://api.tvmaze.com/search/shows?q=<q>` |
| `externalSource` / `externalId` | `"tmdb"` / `id` | `"tvmaze"` / `show.id` |
| `title` | `title` | `show.name` |
| `year` | first 4 digits of `release_date` (else `null`) | first 4 digits of `show.premiered` (else `null`) |
| `genres` | `genre_ids` resolved to names (see below) | `show.genres` |
| `summary` | `overview` | `show.summary` with HTML stripped and entities decoded |
| `posterUrl` | `https://image.tmdb.org/t/p/w500<poster_path>` (null if no `poster_path`) | `show.image.original`, else `medium`, else `null` |

**Why TMDB, not iTunes.** Movies originally came from the iTunes Search API. In December 2026 Apple's movie index behind `media=movie` started returning `resultCount: 0` for every search (verified live) — the endpoint answered successfully, just with nothing in it. Because both sources sit behind the same `SearchResult` adapter, replacing iTunes with TMDB meant writing one new mapper and one new upstream call; the merge, dedupe, ranking, cross-kind rules and add flow were unchanged. The incident is also why the API now reports each source's outcome separately (below).

- **TMDB genres:** search results only carry `genre_ids`. Names come from `/3/genre/movie/list` (cached about a day), layered over a built-in map of TMDB's standard ids, so a genre-list failure never breaks search. Names that differ from our preset chips are mapped (`Science Fiction` → `Sci-Fi`); others (e.g. `Family`, `Western`) come through as custom genres. Unknown ids are dropped.
- **TMDB credentials (server only):** `TMDB_READ_ACCESS_TOKEN` (v4, sent as a Bearer header) is preferred; otherwise `TMDB_API_KEY` (v3, sent as `api_key`). They are read only inside server code, never sent to the browser, and never part of a cache key. See `.env.example`.
- **Kind comes from the source, always.** Everything from TMDB's movie search is a movie; everything from TVMaze is TV — including TV movies and film adaptations listed there. A record's title, type, genre or year never changes its kind, and the add flow files an API result under its source's kind. Example: *Dirty Dancing* is a 1987 movie (TMDB) and a 1988 TV series (TVMaze); a search returns both, each correctly labeled.
- **Dedupe never hides a real version.** The same `externalSource` + `externalId` collapses to one. Records of different kinds are never merged (even with the same title and year), and distinct ids from the same source are never merged (TVMaze's US and UK *The Real Dirty Dancing*, both 2022, both appear). A "keep the richer record" rule exists for the same title + year + kind from two different sources; with today's two sources it can't fire, and it's kept for any future source.
- **Ranking:** results from the two sources are interleaved (each keeps its own order, movies first), then stably sorted: exact title match first (case- and accent-insensitive), then starts-with matches, then the rest. When an exact title exists as both a movie and a TV series, both sit together at the top, and **within that exact-match tier they are ordered by prominence** so a famous show outranks an obscure same-name movie ("Severance" and "The Bear" lead with the 2022 series; the 1987 *Dirty Dancing* film still leads the obscure 1988 series). Prominence is a 0–100 value built from signals each source already returns: TVMaze's `show.weight` (already 0–100, used as-is; the search `score` is relevance, so it's ignored) and TMDB's `popularity` (unbounded, so squashed with `100·(1 − e^(−p/45))`, which puts a TMDB popularity of ~10 level with a TVMaze weight of ~20). If any exact match lacks a signal, the tier keeps the interleaved order. It only reorders: kinds are never changed or merged, tiers are unchanged, and the All / Movies / TV chips still only filter. Capped at 12. Results with no title are dropped; a missing poster is fine; a missing year stays `null`. The TVMaze scale was checked against live weights; the TMDB constant is a heuristic estimate (`TMDB_POPULARITY_SCALE` in `lib/search.ts`).
- **In the UI:** every result shows a prominent **Movie** or **TV series** label and its year, and rows whose title also appears as the other kind say so. **All / Movies / TV** chips above the results (with counts) filter the list without reordering it.
- **Per-source outcomes:** every response includes `sources`, e.g. `{"tmdb": {"status": "ok", "count": 0}, "tvmaze": {"status": "ok", "count": 3}}`. Each source is `ok` (with a count, possibly 0), `failed`, or `not-configured`, and the search panel shows a short note for anything other than "ok with results".
- **Partial failure:** both upstreams are called in parallel with a 5-second timeout each. If one fails or isn't configured, the response has the other's results plus `"partial": true` and `"failedSources": ["tmdb"]` (or `"tvmaze"`). If neither can be searched, the route returns HTTP 502 with a readable `error` and the per-source reasons. A missing or 1-character `q` returns HTTP 400.
- **Caching:** upstream responses are cached on the server (`'use cache'` + `cacheLife`, the Cache Components equivalent of fetch `revalidate`): searches and seasons for about an hour, the TMDB genre list for about a day. Failures are not cached.
- **Seasons:** `/api/shows/<id>/seasons` reads `https://api.tvmaze.com/shows/<id>?embed[]=seasons&embed[]=episodes`. Each season becomes `{ seasonNumber, episodesTotal, episodesWatched: 0, watched: false, verdict: null, note: "" }`. `episodesTotal` is TVMaze's `episodeOrder`, else the count of listed episodes, else `null` (unannounced). A show with no seasons returns `{ "seasons": [] }`.

### Posters

TV posters come from TVMaze (`static.tvmaze.com`); movie posters from TMDB (`image.tmdb.org`, w500), credited as "Poster: TMDB". The six demo movies use TMDB posters and carry their TMDB ids, so searching one shows it as "In your library". `npm run upgrade-demo-posters` produced that: it finds each demo movie on TMDB (title + year), checks that the w500 poster URL really returns an image, then rewrites `lib/demo-data.ts` with the TMDB poster, `posterSource: "TMDB"` and the movie's TMDB id. It only touches those fields, so it can be re-run safely; `--dry-run` checks without writing, and without a key it stops before making any request. Allowed image hosts are in `next.config.ts`.

### Attribution

The footer says "This product uses the TMDB API but is not endorsed or certified by TMDB." with links to TMDB and TVMaze, as TMDB's terms require.

## Accounts and database (Supabase)

**Storage rules.** The database is the single source of truth: every save goes straight to Supabase Postgres. The browser stores only the Supabase-managed sign-in session; library data is never kept in localStorage or any local copy. Posters are stored as URLs.

**Setup**
1. Create a project at supabase.com.
2. Open **SQL Editor**, paste `supabase/schema.sql`, and run it once (it is idempotent, so re-running is safe).
3. **Authentication → Providers → Email**: email sign-in is on by default. *Confirm email* is on by default, so new accounts must click a link before they can sign in; turn it off while testing if you want instant sign-up.
4. **Authentication → URL Configuration**: set **Site URL** to your deployed URL and add `http://localhost:3000` under Redirect URLs (used by confirmation and password-reset emails).
5. Copy **Project URL** and the **anon (publishable) key** from Project Settings → API into `.env.local`:
   ```
   NEXT_PUBLIC_SUPABASE_URL=...
   NEXT_PUBLIC_SUPABASE_ANON_KEY=...
   ```
   On Vercel add the same two variables and **redeploy** — `NEXT_PUBLIC_*` values are baked in at build time. Never use or commit the service-role key; this app does not need it.

If you already ran an older `schema.sql`, re-run the current one: it adds the grants and is safe to repeat.

Without these variables the site runs as the public demo and shows "Accounts aren't configured yet" instead of crashing.

**RLS design.** Row-level security is enabled on `titles` and `seasons`. Policies allow only the `authenticated` role, and only for rows where `user_id = auth.uid()` (seasons are checked through their parent title); there are no policies for `anon`. `updated_at` is maintained by a database trigger.

**Grants matter too.** RLS policies only filter rows; they don't give a role permission to use a table. `schema.sql` therefore grants `select, insert, update, delete` on both tables to the `authenticated` role (and nothing to `anon`), and the policies then scope rows per user. Omit the grants and every API call fails with "permission denied for table titles" even though the policies look right. Grants can only be verified against a real Postgres/Supabase, not by unit tests alone.

**Import format.** A signed-in user can import a JSON array (up to 500 entries / 2 MB):

```json
[
  {
    "title": "Severance", "kind": "tv", "year": 2022, "status": "watching",
    "verdict": "loved", "rating": 5, "genres": ["Sci-Fi", "Thriller"],
    "notes": "Rewatch before season 3.", "dateWatched": "2025-02-01",
    "posterUrl": "https://static.tvmaze.com/uploads/images/medium_portrait/xxx.jpg",
    "externalSource": "tvmaze", "externalId": "44458",
    "seasons": [{ "seasonNumber": 1, "episodesTotal": 9, "episodesWatched": 9, "watched": true, "verdict": "loved", "note": "" }]
  }
]
```

Required: `title`, `kind` (`movie` | `tv`), `status` (`watched` | `watching` | `want-to-watch`). Everything else is optional; `externalSource` defaults to `manual`, and `tmdb` / `tvmaze` entries need an `externalId` and a matching kind. Poster URLs must be https on TMDB, TVMaze or Wikimedia. Invalid entries are skipped, duplicates (same source + id, or exact title + year + kind for manual) are skipped, and the result reads "Imported N, skipped M". Other formats are not guessed.

## Run locally

Requires Node.js 22.12 or newer (Vitest 5's minimum; the app itself runs on Node 20.9+).

```bash
cp .env.example .env.local   # then uncomment ONE TMDB line and paste your token or key
npm install
npm run dev                  # http://localhost:3000 (reloads on save)
```

Production build and checks:

```bash
npm test           # unit tests (Vitest, runs once)
npm run build
npm start          # serves the build at http://localhost:3000 — re-run `npm run build` after every code change
npm run lint
```

Without a TMDB key everything still runs: TV search works and movie search reports "not configured". On Vercel, add `TMDB_READ_ACCESS_TOKEN` (or `TMDB_API_KEY`) under Project → Settings → Environment Variables, then redeploy.

## Tests

`npm test` runs the Vitest suites in `tests/`:

- `search.test.ts` — TMDB mapping (w500 poster URLs, `poster_path: null`, missing `release_date`, adult and untitled results dropped), genre id → name resolution (`Science Fiction` → `Sci-Fi`, unmapped names kept, the built-in fallback when the genre list is unavailable), TVMaze mapping, dedupe (never across kinds, never distinct same-source ids), ranking, prominence ordering inside the exact-match tier (Severance and The Bear: series first; Dirty Dancing: movie first; missing-signal fallback), the 12-result cap, the **Dirty Dancing case** (1987 TMDB movie + 1988 TVMaze series both survive with kinds unchanged, rank together at the top, filter by kind), per-source outcomes (ok-with-zero vs failed vs not-configured), partial failure, query validation and seasons pre-fill.
- `api-routes.test.ts` — the two route handlers with the network layer mocked: 400 for short queries, no-key behaviour (TMDB never called, `partial: true`, `tmdb: not-configured`), TMDB timeout, a zero-result source reported as ok/0, 502 when both fail, Inception 2010 ranked first, and the seasons route's empty / 400 / 404 / 502 paths.
- `tmdb-auth.test.ts` — credential selection (v4 Bearer preferred, v3 `api_key` fallback, blank = not configured).
- `db.test.ts` — row ↔ Title/Season mapping, season shortcuts, Next up clearing on status change, edit normalization, season stepper clamping and toggling, duplicate / expired-session error classification.
- `export.test.ts` — JSON export shape and its round trip through the import validator, CSV cells and rows (notes with commas, quotes and newlines, formula guarding), file names.
- `seasons.test.ts` — the "Refresh from TVMaze" merge (add missing, update totals, never delete, preserve progress) and the add-a-season input checks.
- `library.test.ts` — stats (average rating, watched this year), filters, search and sorting on database-shaped rows, progress lines.
- `import.test.ts` — import validation (required fields, kind vs source, poster hosts, limits), duplicate planning, summary text.
- `library-api.test.ts` — the data layer against a fake client: add with rollback when seasons fail, duplicate mapping, updates, deletes, never-throw behaviour.
- `add-title.test.ts` — the "In your library" check, building Titles + Seasons, "Poster: TMDB" credits, and filing API results by their source's kind.

Fixtures in `tests/fixtures/` are **live TVMaze responses** (recorded 2026-12-19, trimmed) and **hand-built TMDB responses** in TMDB's documented shape — see `tests/fixtures/README.md`.

## Roadmap

| Milestone | Scope | Status |
| --- | --- | --- |
| 1 | Demo shelf: full layout with labeled sample data | ✅ Built and deployed |
| 2 | Live search: TMDB (movies) + TVMaze (TV), normalized into one result type; add flow | ✅ Live on Vercel; search verified on the deployed site on Dec 19, 2026 |
| 3 | Accounts + database: Supabase auth, `titles` / `seasons` tables with row-level security, JSON import | ✅ Live; two-account privacy test passed Dec 19, 2026 |
| 4 | Export, season tools, Want to Watch shortcuts, phone polish | Built and unit-tested; awaiting live check |

## Privacy

- The public shelf is **sample demo data**; its ratings, notes and dates are invented. It is never written to any account.
- Signed in, your library lives in your Supabase account, protected by row-level security (design above). The browser keeps only the Supabase session token and nothing from your library.
- Export files are built in your browser from the library already on screen and saved to your computer; nothing is uploaded.
- Search queries go to this site's own `/api` routes, which forward them to TMDB and TVMaze.
- Account isolation was confirmed by a live two-account test on December 19, 2026, in both directions. That is a point-in-time check, so re-run it after any change to `schema.sql`.
- No secrets are committed. `.env*` files are git-ignored except the placeholder `.env.example`. The TMDB key is server-only; the Supabase anon key is public by design and safe only because of RLS.

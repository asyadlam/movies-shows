# Movies & Shows Tracker

A personal tracker for movies and TV shows: search real catalogs, save a private library with verdicts, ratings, notes and per-season progress, and export it any time.

**Live: https://movies-shows-one.vercel.app**

**Try it:** signed out, the site is a clearly labeled **demo** with sample data and working search. Sign up with an email and password to get your own private library.

> **Status: Milestones 1–4 are live and verified.**
> - **Search** (TMDB movies + TVMaze TV, one ranked result type) — verified live on December 19, 2026, including the iTunes movie index silently returning zero results and the migration to TMDB behind the same adapter.
> - **Accounts and privacy** (email/password auth, Postgres row-level security) — verified live on December 19, 2026 with a two-account privacy test: isolation in both directions, and CRUD, import and delete persisting across reloads. That test ran after fixing missing table grants (see *Interesting problems*).
> - **Milestone 4** (export, season tools, Want to Watch shortcuts) — verified live on December 22, 2026: JSON and CSV export contents checked, Want to Watch transitions with Next up clearing, and season refresh from TVMaze.
>
> - **Languages** (original-title search, language filter and tags, K-drama filter) — **built, not verified live.** Unit-tested with hand-built fixtures; the real TMDB/TVMaze responses and the optional language columns have not been exercised yet.
> - **Milestone 6** (match posters and details on import, "Find poster and details", exact season position "I'm at…", new-season tracker) — **built, not verified live.** Unit-tested and builds clean; matching against the real TMDB/TVMaze and the Supabase writes have not been exercised yet.
>
> **Not verified:** password-reset email delivery (implemented, never exercised end to end); re-importing an exported file back into the *same* account on the live site (covered by unit round-trip tests only); and real-phone layout (checked in a 390px browser window only).

## Screenshots

Demo data only; no real library is shown. Posters appear as designed fallback tiles in these captures because they were taken in an environment that couldn't reach the poster hosts. On the live site they are real posters.

![Desktop demo shelf: stats strip, tabs, search, genre chips and the poster grid](docs/screenshots/demo-shelf-desktop.png)

![Search results for "dirty dancing": the 1987 movie and the 1988 TV series, each labeled](docs/screenshots/search-dirty-dancing.png)

![TV title detail with per-season progress, desktop (captured before the simplified season layout)](docs/screenshots/tv-detail-seasons-desktop.png)

![Demo shelf at phone width, tabs in a 2×2 grid](docs/screenshots/demo-shelf-phone.png)

![TV title detail as a bottom sheet at phone width](docs/screenshots/tv-detail-phone.png)

## What it does

**Milestone 1 — the shelf.** Stats strip (titles, movies watched, TV shows, favorites, seasons completed, want to watch, average rating, watched this year); tabs for All / Movies / TV Shows / Want to Watch with Next up titles pinned first; genre chips, accent-insensitive search and four sorts; a poster grid and a detail view (modal on desktop, bottom sheet on phones) with per-season progress.

**Milestone 2 — real search.** Search movies (TMDB) and TV (TVMaze) from one box. Every result is labeled Movie or TV series; All / Movies / TV chips filter them. Anything already in your library shows "In your library". Add from a result (pre-filled, TV seasons included) or add manually.

**Milestone 3 — accounts and a real library.** Email/password sign up and sign in; the library is saved straight to Postgres and only you can read it. Edit, delete, season progress, and Import JSON. If a TV title's seasons fail to save, the half-created title is removed.

**Milestone 4 — daily use.** Export JSON (same shape Import accepts) and CSV; season shortcuts (mark complete / not started, add or remove a season, refresh from TVMaze); one-tap Start watching and Mark watched; phone polish.

**Milestone 6 — import enrichment and exact position.** Import JSON can match each manual title against TMDB/TVMaze and add the poster, year, genres, summary and seasons, keeping your status, verdict, rating, notes and dates. A manual title has a one-off **Find poster and details** button. For a TV show, **I'm at…** sets your exact place (season + last finished episode); the card and detail view show "At S2 E5 · next: S2 E6", "Finished" or "Not started".

**Simpler screens.** Season tracking is one position and a row of season chips: the card says "S2 E5 of 10 · next E6" (or "Finished · 3 seasons", "Not started · 3 seasons", "Want to watch") with small dots per season, and the detail view shows season chips (tap to select, the small ✓ marks that whole season complete or resets it), only the selected season with a − / + stepper and progress bar, a one-row **I'm at…**, and "Finished the show" / "Haven't started". Refresh from TVMaze and add / remove a season live under a closed **Season options**. Per-season verdicts and notes are still stored and still exported; they just aren't shown or edited in the main flow. Import and export sit under one **My Data** menu (Import JSON…, Export JSON, Export CSV), and genres are a single dropdown with counts ("Drama (14)") and a × to clear.

**New seasons and upcoming episodes.** Signed in, a **Coming soon** section lists the TVMaze shows in your library that have a new season or new episodes on the way, soonest first ("Season 3 premieres Mar 14, 2027", "S2 E6 airs Jan 9, 2027", "Season 3 — date not announced yet"). Cards get a small badge ("New season Mar 2027" / "New episodes"), and **Add Season N to my library** (in Coming soon or the show's detail view) runs the same merge as *Refresh seasons from TVMaze*, which adds missing seasons and updates totals but never touches progress, verdicts or notes. It checks once when you open the app signed in and again on **Check for new seasons**. Only shows added from TVMaze take part; manual and TMDB titles never appear and nothing nags about them. Nothing is stored: "new" is worked out at check time by comparing TVMaze's season list and next unaired episode (from `GET /api/shows/<id>/upcoming`, cached on the server for about a day) with the seasons in your library, so adding a season clears its badge on its own. The demo has no Coming soon section, because its sample data has no real air dates and none are invented.

**Languages (French, Korean, Italian).** Search also matches original titles. TMDB movie search runs in English first; if no result has the typed title (or original title) exactly, it retries the same query as `fr-FR`, then `ko-KR`, then `it-IT`, stopping at the first that finds an exact match, and merges those hits by TMDB id. The title shown stays the English one (looked up per hit, falling back to the localized title); the original title appears quietly under it ("Original: 기생충 · Korean"). TVMaze results carry the show's language and its network / web-channel country. The library gets a **language dropdown** next to the genre dropdown (only languages present, with counts: English, French, Korean, Italian, Other), a small FR / KO / IT tag on cards, and the original title under the title. **K-drama** is not a language: it is a quick filter derived from *TV + origin country KR* (or Korean language when no country is known) and is labelled as such. Import matching compares original titles too, ignoring accents, case and punctuation (Hangul compared as-is), so "Les Gendarmes de Saint Tropez" can match a French original title.

*Saving language data needs three new columns, which are **not** part of `supabase/schema.sql`.* The proposed migration is in `docs/proposed-migration-language.sql`. Until you run it and set `NEXT_PUBLIC_LANGUAGE_COLUMNS=1`, search results, the add modal and import matching show and use language data, but nothing language-related is written to the database, and the library filter/tags only show for titles that have the data (the demo shelf does). Existing titles are backfilled only on request: **Find poster and details** (manual titles) or **Add language info** (titles from search); there is no silent mass migration.

Limitations: TVMaze search returns one name per show and alternate names (akas) are not fetched, so a TV show typed by its Korean or other original name will not auto-match unless TVMaze's own name equals it (it goes to review). TMDB movie search results give the original language but not the origin country, so a Korean *movie* is Korean-language but not a "K-drama" (which needs TV). Each no-exact-match search can cost up to 3 extra TMDB searches plus up to 3 English-title lookups (cached about an hour).

**Favorites tab.** The tab row is All / Movies / TV Shows / Want to Watch / Favorites; Favorites lists every title whose verdict is Favorite (movies and shows together) with a count, and search, sort, genre and language filters work inside it. The stats strip shows Titles, Movies watched, TV shows, Favorites, Want to watch and Average rating; "Watched this year" and "Seasons completed" were removed from the display only (dates and season data are still stored and exported).

## Architecture

```mermaid
flowchart LR
  B["Browser<br/>(React client)"]
  subgraph N["Next.js on Vercel"]
    P["Pages<br/>(prerendered shell)"]
    S["/api/search"]
    SH["/api/shows/[id]/seasons"]
  end
  T[("TMDB<br/>movies")]
  V[("TVMaze<br/>TV")]
  subgraph SB["Supabase"]
    A["Auth"]
    D[("Postgres<br/>titles, seasons<br/>RLS + grants")]
  end
  B --> P
  B --> S
  B --> SH
  S --> T
  S --> V
  SH --> V
  B -- "anon key + user JWT" --> A
  B -- "anon key + user JWT" --> D
```

The browser talks to Supabase **directly** with the public anon key; there is no service-role key anywhere, so row-level security is the only thing between users and each other's data. The TMDB key lives only in server code (`/api/search`).

Stack: Next.js 16 (App Router, Cache Components) + TypeScript, Tailwind CSS v4, `next/image` with an allow-list of poster hosts, Supabase (`@supabase/supabase-js`, browser client only), Vitest, npm.

```
app/                   page.tsx (prerendered), api/search, api/shows/[id]/seasons
components/            TrackerApp (demo vs signed-in), Library, DetailModal, SeasonsSection,
                       Add/Auth/Import modals, useAuth, useLibrary, Sheet, Poster, …
lib/                   search.ts (pure normalization + ranking), upstream.ts (server calls),
                       db.ts + library-api.ts (rows, queries), import.ts, export.ts, seasons.ts,
                       library.ts (stats/filter/sort), add-title.ts, demo-data.ts, types.ts
supabase/schema.sql    Tables, indexes, grants, RLS policies, updated_at trigger
scripts/               upgrade-demo-posters.mjs
tests/                 Vitest suites + recorded fixtures
docs/                  screenshots/, demo-script.md
```

### Two-source search normalization

Two APIs with different response shapes are normalized into one `SearchResult` (`externalSource`, `externalId`, `title`, `kind`, `year`, `posterUrl`, `genres`, `summary`). The logic is pure (`lib/search.ts`) and tested without the network.

| | Movies — TMDB | TV — TVMaze |
|---|---|---|
| Endpoint | `/3/search/movie?query=<q>&include_adult=false` | `/search/shows?q=<q>` |
| `externalSource` / `externalId` | `"tmdb"` / `id` | `"tvmaze"` / `show.id` |
| `title` | `title` | `show.name` |
| `year` | first 4 digits of `release_date` (else `null`) | first 4 digits of `show.premiered` (else `null`) |
| `genres` | `genre_ids` resolved to names | `show.genres` |
| `summary` | `overview` | `show.summary`, HTML stripped |
| `posterUrl` | `image.tmdb.org/t/p/w500<poster_path>` (else `null`) | `show.image.original`, else `medium`, else `null` |

- **Kind comes from the source, always.** TMDB movie results are movies; TVMaze results are TV, including TV movies. Nothing else (title, genre, year) changes a kind.
- **Dedupe never hides a real version.** Same source + id collapses to one. Different kinds are never merged, and distinct ids from one source are never merged.
- **Ranking.** The two result lists are interleaved, then stably sorted: exact title match, then starts-with, then the rest. Inside the exact-match tier, results are ordered by a 0–100 *prominence* built from each source's own signal: TVMaze's `show.weight` as-is, and TMDB's `popularity` squashed with `100·(1 − e^(−p/45))`. If any exact match lacks a signal, the interleaved order stands. Ranking only reorders; it never changes or merges kinds. Capped at 12 results. The TVMaze scale was checked against live weights; the TMDB constant is a heuristic (`TMDB_POPULARITY_SCALE`).
- **Per-source outcomes.** Every response says what each source did, e.g. `{"tmdb": {"status": "ok", "count": 0}, "tvmaze": {"status": "ok", "count": 3}}`, where status is `ok` (possibly with 0), `failed` or `not-configured`. The search panel shows a note for anything other than "ok with results".
- **Partial failure.** Both upstreams are called in parallel with a 5-second timeout. If one fails, the response carries the other's results plus `partial: true` and `failedSources`. If neither works, the route returns 502 with readable reasons; a missing or 1-character `q` is a 400.
- **Caching.** Upstream responses are cached server-side (`'use cache'` + `cacheLife`): searches and seasons about an hour, the TMDB genre list about a day. Failures aren't cached.
- **Genres.** TMDB returns only ids; names come from the genre list over a built-in fallback map. Names are mapped onto the app's preset chips (`Science Fiction` and TVMaze's `Science-Fiction` → `Sci-Fi`); others pass through as custom genres.
- **Seasons.** `/api/shows/<id>/seasons` reads TVMaze's embedded seasons and episodes. `episodesTotal` is the season's `episodeOrder`, else the count of listed episodes, else `null` (unannounced).

### Posters

TV posters come from TVMaze, movie posters from TMDB (w500), credited per title. Posters are stored as **URLs**, never copied to storage. The demo movies carry TMDB ids and posters (`npm run upgrade-demo-posters` rewrote them; it needs a TMDB key, supports `--dry-run`, and is safe to re-run). Allowed image hosts are in `next.config.ts`.

### Database (Supabase)

`supabase/schema.sql` creates two tables and is safe to re-run:

- `titles` — one row per title per user (`user_id` → `auth.users`, cascade). Check constraints on `kind`, `status`, `verdict`, `rating` (1–5) and `external_source`. A **partial unique index** on `(user_id, external_source, external_id) where external_id is not null` is what backs the "In your library" guard.
- `seasons` — one row per season, `title_id` → `titles` (cascade), unique `(title_id, season_number)`.
- `updated_at` is maintained by a database trigger, not app code.

**Storage rules.** The database is the single source of truth: every save goes straight to Postgres. The browser stores only the Supabase-managed sign-in session; library data is never kept in localStorage or any local copy.

**Grants and RLS.** The schema grants `select, insert, update, delete` on both tables to the `authenticated` role only, revokes the extra default privileges (`truncate, references, trigger`), and revokes everything from `anon`. Row-level security is on for both tables, and the only policies are for `authenticated`, scoped to `user_id = auth.uid()` (seasons through their parent title). A signed-out visitor can read and write nothing.

### Import and export format

Import JSON (signed in) accepts an array of up to 500 entries / 2 MB, and Export JSON produces exactly this shape:

```json
[
  {
    "title": "Severance", "kind": "tv", "year": 2022, "status": "watching",
    "verdict": "favorite", "rating": 5, "genres": ["Sci-Fi", "Thriller"],
    "notes": "Rewatch before season 3.", "dateWatched": null, "nextUp": false,
    "posterUrl": "https://static.tvmaze.com/uploads/images/medium_portrait/xxx.jpg",
    "externalSource": "tvmaze", "externalId": "44458",
    "seasons": [{ "seasonNumber": 1, "episodesTotal": 9, "episodesWatched": 9, "watched": true, "verdict": "liked", "note": "" }]
  }
]
```

- Required: `title`, `kind` (`movie` | `tv`), `status` (`watched` | `watching` | `want-to-watch`). Verdicts are `favorite`, `liked` or `didnt-like`. `externalSource` defaults to `manual`; `tmdb` / `tvmaze` entries need an `externalId` and a matching kind. Poster URLs must be https on TMDB, TVMaze or Wikimedia.
- Invalid entries are skipped, duplicates are skipped (same source + id, or exact title + year + kind for manual titles), and the result reads "Imported N, skipped M". Other formats are not guessed.
- **Match posters and details automatically** (checkbox in the import preview, on by default; applies to manual entries and entries without a poster). Each title is searched one after another through this site's own `/api/search` (the TMDB token never reaches the browser), with "Matching 12 of 58" and a Cancel button; nothing is written until the end. The rule is deliberately conservative: a match is applied automatically only if the **top** search result has exactly the same title (case and accents ignored), the **same kind** (movie / TV), and the same year if your entry has one. Anything else with results goes to a review list showing up to four candidates (poster, title, year, Movie / TV label) where you pick one or keep the title manual; no results or an unavailable source leaves it manual with a note. A match fills poster, year, genres, summary and source/id; your status, verdict, rating, notes, dateWatched and Next up are kept, and genres or seasons written in the file win over the match. Matched TV shows get their seasons from TVMaze: a `watched` show has every season complete, `watching` and `want-to-watch` start at 0 (set the exact place with **I'm at…**). A match already in your library is skipped as a duplicate. The summary reads "Imported N (M matched with posters, K kept manual, S skipped as duplicates, I invalid)."
- **Find poster and details** (detail view of a manual title): the same search for one title, restricted to its own kind, updating it in place.
- **Export CSV** has one row per title: `title, kind, year, status, verdict, rating, genres, dateWatched, nextUp, notes, seasons` (seasons like `S1 9/9, S2 4/10`). It starts with a UTF-8 byte-order mark for Excel, and text cells beginning with `=`, `+`, `-` or `@` get a leading apostrophe so spreadsheets don't run them as formulas.
- Exports are built in the browser from the already-loaded library. A title's `summary` and poster credit line aren't part of the format and aren't exported. The demo has no export.

## Interesting problems

**1. A dead upstream that looked like "no matches."** Movie search originally used the iTunes Search API. In December 2026 its movie index started answering every query successfully with `resultCount: 0`, so the site simply found no movies. Two things came out of it: movies moved to TMDB, which took one new mapper because both sources sit behind the same `SearchResult` adapter; and the API now reports each source's outcome separately (`ok` with a count, `failed`, `not-configured`), so the search panel can say "movie search returned nothing" or "movie search is down" instead of silently looking like a miss.

**2. RLS policies are not grants.** Sign-up worked, but every library read and write failed with `permission denied for table titles` (PostgREST 403). Row-level security only filters rows; the `authenticated` role also needs table privileges, which tables created through SQL (unlike the dashboard's Table Editor) don't get. A local Postgres stand-in had masked the gap. The fix was explicit `grant`s to `authenticated` in `schema.sql`; a follow-up pass then revoked the extra default privileges (`truncate`, `references`, `trigger`) and everything from `anon`, so the role holds only what the app uses. A unit test now guards the grant lines, but only a real Postgres/Supabase can verify privileges, which is why the live two-account test matters.

**3. Same title, different kind.** *Dirty Dancing* is a 1987 film (TMDB) and a 1988 TV series (TVMaze). Kind therefore comes from the source and is never inferred or deduped across kinds; both results appear, labeled Movie and TV series. To stop an obscure same-name result outranking a famous one, exact matches are ordered by prominence: *Severance* and *The Bear* lead with the series, while the 1987 film still leads the obscure series.

## Run locally

Requires Node.js 22.12 or newer (Vitest 5's minimum).

```bash
git clone https://github.com/asyadlam/movies-shows.git
cd movies-shows
npm install
npm run dev        # http://localhost:3000
```

**Demo mode works with no environment variables at all:** the shelf shows sample data, TV search works, movie search says it isn't configured, and saving says accounts aren't set up. To enable more, `cp .env.example .env.local` and fill in:

| Variable | Where to get it | Exposure |
|---|---|---|
| `TMDB_READ_ACCESS_TOKEN` | themoviedb.org → Settings → API → *API Read Access Token* (preferred) | **Server-only secret** |
| `TMDB_API_KEY` | same page → *API Key* (v3; used only if the token is unset) | **Server-only secret** |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API → Project URL | Public |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → Project Settings → API → anon / publishable key | Public (safe only because of RLS) |

**Database setup (once per Supabase project):**
1. Create a project at supabase.com.
2. SQL Editor → paste all of `supabase/schema.sql` → Run. This creates the tables, **grants**, RLS policies and trigger; it's idempotent. If you ran an older version, re-run it.
3. Authentication → Providers → Email: *Confirm email* is on by default, so new accounts must click an emailed link before signing in; turn it off for quick local testing.
4. Authentication → URL Configuration: set Site URL to your deployed URL and add `http://localhost:3000` as a redirect URL.
5. Put the two `NEXT_PUBLIC_SUPABASE_*` values in `.env.local`, and in Vercel's environment variables **before** deploying. They're inlined at build time, so redeploy after changing them. Never add a service-role key; the app doesn't use one.

Production build:

```bash
npm run build
npm start          # http://localhost:3000 — rebuild after every code change
```

## Tests

```bash
npm test           # Vitest, runs once
npm run lint
npm run build
```

**292 tests in 17 files**, all unit tests with no network or database:

- `search.test.ts`, `api-routes.test.ts`, `tmdb-auth.test.ts` — both sources' mapping, genres, dedupe, ranking and prominence (including the Dirty Dancing, Severance and The Bear cases), per-source outcomes, partial failure, the route handlers with the network mocked, credential selection.
- `db.test.ts`, `library-api.test.ts`, `library.test.ts` — row ↔ app mapping, edit normalization, season stepper and shortcuts, Next up clearing, error classification, the data layer against a fake client (including add-with-rollback), stats, filters, search and sorts on database-shaped rows.
- `import.test.ts`, `export.test.ts`, `seasons.test.ts`, `add-title.test.ts` — import validation and duplicate planning, export JSON round-tripping through the import validator, CSV quoting, the TVMaze season-refresh merge, building titles from results.
- `enrich.test.ts`, `position.test.ts` — the matching rule (exact + same kind auto-accepts; same title of the other kind, a year mismatch, or a non-top exact match goes to review; no results stays manual), field preservation, season completion for watched series, duplicate-after-match skipping, cancel and failure handling, the summary text; and exact season position (earlier seasons complete, chosen season partial, later seasons reset, verdicts and notes untouched, unannounced totals, finished / not started, derived labels across a season boundary).
- `upcoming.test.ts` — new-season / future-premiere / next-episode detection, unannounced dates, manual and TMDB shows excluded, date formatting, soonest-first sorting, and the badge clearing after a season is added; plus the `/upcoming` route in `api-routes.test.ts`.
- `season-view.test.ts`, `components.test.tsx` — the card line, season chips and the ✓ toggle semantics, genre counts / filter / fallback; and (in jsdom, using `@testing-library/react`) the genre dropdown, the My Data menu actions, Escape / outside click, and the simplified seasons view (stepper, chip ✓, "I'm at…", read-only demo).
- `language.test.ts` — the retry order (fr → ko → it, stopping at the first exact match, one request for an English title), original titles kept beside English display titles, TVMaze language / country, K-drama derivation, language counts and filter, import matching through the original title (punctuation, accents, Hangul), and the flag-gated storing of language fields (hand-built fixtures; see `tests/fixtures/README.md`). `components.test.tsx` also covers the language dropdown and card tag.
- `schema.test.ts` — checks that `schema.sql` keeps the grant and revoke lines and grants nothing to `anon`.

Fixtures in `tests/fixtures/` are **live TVMaze responses** (recorded 2026-12-19, trimmed) and **hand-built TMDB responses** in TMDB's documented shape (see `tests/fixtures/README.md`).

What unit tests can't show, and was checked by hand on the live site instead: real sign-in, RLS isolation between accounts, grants, and upstream behavior.

## Privacy and attribution

- The public shelf is **sample demo data**; its ratings, notes and dates are invented, and it is never written to any account.
- Signed in, your library lives in your Supabase account, protected by row-level security and least-privilege grants. The browser keeps only the Supabase session token. Export files are built in your browser and saved to your computer; nothing is uploaded.
- Search queries go to this site's own `/api` routes, which forward them to TMDB and TVMaze.
- No secrets are committed: `.env*` is git-ignored except the placeholder `.env.example`. The TMDB key is server-only; the Supabase anon key is public by design.
- This product uses the TMDB API but is not endorsed or certified by TMDB. Movie data and posters from [TMDB](https://www.themoviedb.org/). TV data and posters from [TVMaze](https://www.tvmaze.com/).

## Roadmap and known limitations

- **Password reset** is implemented but its email delivery has never been verified end to end.
- **Supabase Free projects pause after about a week of inactivity**, so a long-idle deployment can show an error until the project is resumed from the dashboard.
- **Poster URLs are not copied to storage.** If an image host changes or removes a file, that poster falls back to the generated tile.
- **No offline writes.** Every change goes straight to the database; with no connection, saves fail with a message and the old values stay.
- Export omits a title's summary, and re-importing into a library that already has a title skips it by design.
- **No notifications.** New-season alerts are in-app only: no email or push. You see them when you open the app or press Check for new seasons. Dismissing an alert isn't remembered (there is nothing stored); it clears when the season is added.
- **Milestone 6 is built, not verified live.** The multi-season "I'm at…" save is one update per season, not a single database transaction; if one fails, the app re-reads the seasons and shows what is actually saved. For earlier seasons with no announced episode count, the season is marked watched and its episode count is left as it was.
- Real-phone layout is checked only in a 390px browser window.

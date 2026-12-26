# Test fixtures

- `tvmaze-*.json` — **live TVMaze responses** recorded on 2026-12-19 from
  `https://api.tvmaze.com/search/shows?q=…` and
  `https://api.tvmaze.com/shows/44933?embed[]=seasons&embed[]=episodes`.
  Trimmed to the first few results and to the fields the app reads (plus a
  few neighbours for realism); values are unchanged.
  `tvmaze-search-dirty-dancing.json`: the 1988 series has no summary and no
  genres — a sparse record that must still survive next to the 1987 movie.
  Each hit also keeps TVMaze's `show.weight` (0–100 prominence rating), which
  the ranking uses; `tvmaze-search-the-bear.json` is a live recording of the
  first two hits for "the bear" (The Bear, weight 99; I Kill The Bear, 97).
- `tmdb-*.json` — **hand-built** in the shape of TMDB's documented responses
  (`/3/search/movie`: `page`, `results[]` with `id`, `title`, `release_date`,
  `overview`, `poster_path`, `genre_ids`, `adult`; `/3/genre/movie/list`:
  `genres[]` of `{ id, name }`). The sandbox that built this had no TMDB key,
  so ids, poster paths and descriptions are illustrative and were not checked
  against the live API. They deliberately include a `poster_path: null`
  result, an empty and a missing `release_date`, an unknown genre id, a blank
  title and an `adult: true` result. `tmdb-genre-movie-list.json` adds one
  extra genre ("Fixture Genre", id 424242) to prove live names are used on top
  of the built-in fallback.

`tmdb-search-severance.json` and `tmdb-search-the-bear.json` hold one invented
  same-name movie each (ids 9004…/9005…; Severance 2006, The Bear 1988) with
  low `popularity`; `tmdb-search-dirty-dancing.json` carries `popularity`
  20.4 for the 1987 film. These popularity values are illustrative, not
  recorded from TMDB.

The iTunes fixtures were removed with the iTunes adapter (Apple's movie
search index started returning resultCount 0 in December 2026).

## Language fixtures (Dec 2026, hand-built)

`tmdb-search-gendarme-*`, `tmdb-search-parasite-*`, `tmdb-search-sorpasso-*`, `tmdb-movie-*-en`,
`tmdb-search-inception-lang` and `tvmaze-search-crash-landing` / `-lupin` are **hand-written** in the shape
TMDB and TVMaze return (the real calls aren't reachable from the build sandbox). Ids starting with `9002…` /
`9003…` are made up. They exist to test the original-title retries and language fields, not to record live data.

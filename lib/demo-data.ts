/**
 * DEMO DATA — sample library for Milestone 1.
 *
 * Everything in this file is placeholder content used to judge the design
 * before real accounts and a database exist. Ratings, verdicts, notes and
 * dates are invented. Poster URLs are real and were checked to return images;
 * `posterSource` records where each one came from.
 *
 * TV posters: TVMaze API (api.tvmaze.com), image hosted on static.tvmaze.com.
 * Movie posters: Wikimedia-hosted theatrical posters (upload.wikimedia.org),
 * used because the iTunes Search API could not be reached while building
 * Milestone 1. Milestone 2 is expected to switch movies to iTunes artwork.
 */
import type { Season, Title } from "./types";

const WIKI = "Wikimedia (English Wikipedia theatrical poster)";
const TVMAZE = "TVMaze API (static.tvmaze.com)";

export const demoTitles: Title[] = [
  // ---------- Movies (demo) ----------
  {
    id: "demo-spirited-away",
    externalSource: "manual",
    externalId: null,
    title: "Spirited Away",
    kind: "movie",
    year: 2001,
    posterUrl: "https://upload.wikimedia.org/wikipedia/en/d/db/Spirited_Away_Japanese_poster.png",
    posterSource: WIKI,
    genres: ["Animation", "Fantasy", "Adventure"],
    summary:
      "A sullen ten-year-old wanders into a spirit world and has to work in a bathhouse for gods to free her parents. Hayao Miyazaki's Studio Ghibli classic.",
    status: "watched",
    verdict: "favorite",
    rating: 5,
    notes: "Demo note: the kind of film I'd rewatch every winter. (Sample data, not a real review.)",
    dateWatched: "2026-01-11",
    nextUp: false,
    createdAt: "2026-01-11T20:00:00Z",
  },
  {
    id: "demo-amelie",
    externalSource: "manual",
    externalId: null,
    title: "Amélie",
    kind: "movie",
    year: 2001,
    posterUrl: "https://upload.wikimedia.org/wikipedia/en/5/53/Amelie_poster.jpg",
    posterSource: WIKI,
    genres: ["Comedy", "Romance"],
    summary:
      "A shy Montmartre café waitress decides to quietly improve the lives of the people around her, while dodging a chance at love herself.",
    status: "watched",
    verdict: "liked",
    rating: 4,
    notes: "Demo note: charming, a little too whimsical in the middle. (Sample data.)",
    dateWatched: "2026-02-08",
    nextUp: false,
    createdAt: "2026-02-08T21:30:00Z",
  },
  {
    id: "demo-inception",
    externalSource: "manual",
    externalId: null,
    title: "Inception",
    kind: "movie",
    year: 2010,
    posterUrl:
      "https://upload.wikimedia.org/wikipedia/en/2/2e/Inception_%282010%29_theatrical_poster.jpg",
    posterSource: WIKI,
    genres: ["Science Fiction", "Thriller", "Action"],
    summary:
      "A thief who steals secrets from people's dreams is offered a way home if he can plant an idea instead of taking one.",
    status: "watched",
    verdict: "liked",
    rating: 4,
    notes: "Demo note: the hallway fight still holds up. (Sample data, placeholder opinion.)",
    dateWatched: "2026-04-19",
    nextUp: false,
    createdAt: "2026-04-19T19:15:00Z",
  },
  {
    id: "demo-la-la-land",
    externalSource: "manual",
    externalId: null,
    title: "La La Land",
    kind: "movie",
    year: 2016,
    posterUrl: "https://upload.wikimedia.org/wikipedia/en/a/ab/La_La_Land_%28film%29.png",
    posterSource: WIKI,
    genres: ["Musical", "Romance", "Drama"],
    summary:
      "A jazz pianist and an aspiring actress fall for each other in Los Angeles while chasing ambitions that pull them apart.",
    status: "watched",
    verdict: "didnt-like",
    rating: 2,
    notes: "Demo note: gorgeous to look at, but it didn't land for me. (Sample data.)",
    dateWatched: "2026-06-02",
    nextUp: false,
    createdAt: "2026-06-02T22:00:00Z",
  },
  {
    id: "demo-past-lives",
    externalSource: "manual",
    externalId: null,
    title: "Past Lives",
    kind: "movie",
    year: 2023,
    posterUrl: "https://upload.wikimedia.org/wikipedia/en/d/da/Past_Lives_film_poster.png",
    posterSource: WIKI,
    genres: ["Drama", "Romance"],
    summary:
      "Two childhood friends from Seoul reconnect over two decades and two continents, wondering what might have been.",
    status: "want-to-watch",
    verdict: null,
    rating: null,
    notes: "Demo note: saving this for a quiet Sunday. (Sample data.)",
    dateWatched: null,
    nextUp: true,
    createdAt: "2026-10-03T18:00:00Z",
  },
  {
    id: "demo-dune-part-two",
    externalSource: "manual",
    externalId: null,
    title: "Dune: Part Two",
    kind: "movie",
    year: 2024,
    posterUrl: "https://upload.wikimedia.org/wikipedia/en/5/52/Dune_Part_Two_poster.jpeg",
    posterSource: WIKI,
    genres: ["Science Fiction", "Adventure", "Drama"],
    summary:
      "Paul Atreides joins the Fremen of Arrakis and wages war on the house that destroyed his family, while dreading the future he foresees.",
    status: "want-to-watch",
    verdict: null,
    rating: null,
    notes: "Demo note: need to rewatch Part One first. (Sample data.)",
    dateWatched: null,
    nextUp: false,
    createdAt: "2026-11-21T17:45:00Z",
  },

  // ---------- TV shows (demo) ----------
  {
    id: "demo-fleabag",
    externalSource: "tvmaze",
    externalId: "16149",
    title: "Fleabag",
    kind: "tv",
    year: 2016,
    posterUrl: "https://static.tvmaze.com/uploads/images/original_untouched/192/482341.jpg",
    posterSource: TVMAZE,
    genres: ["Comedy", "Drama"],
    summary:
      "A sharp, grieving Londoner talks straight to the camera as she wrecks and repairs her relationships with family, lovers and a priest.",
    status: "watched",
    verdict: "favorite",
    rating: 5,
    notes: "Demo note: twelve perfect episodes. (Sample data, not a real review.)",
    dateWatched: "2026-03-01",
    nextUp: false,
    createdAt: "2026-02-22T20:00:00Z",
  },
  {
    id: "demo-dark",
    externalSource: "tvmaze",
    externalId: "17861",
    title: "Dark",
    kind: "tv",
    year: 2017,
    posterUrl: "https://static.tvmaze.com/uploads/images/original_untouched/504/1262352.jpg",
    posterSource: TVMAZE,
    genres: ["Science Fiction", "Mystery", "Drama"],
    summary:
      "A missing child in a small German town exposes a time-travel knot binding four families across several generations.",
    status: "watched",
    verdict: "liked",
    rating: 4,
    notes: "Demo note: kept a family-tree diagram open the whole time. (Sample data.)",
    dateWatched: "2026-05-24",
    nextUp: false,
    createdAt: "2026-04-30T21:00:00Z",
  },
  {
    id: "demo-severance",
    externalSource: "tvmaze",
    externalId: "44933",
    title: "Severance",
    kind: "tv",
    year: 2022,
    posterUrl: "https://static.tvmaze.com/uploads/images/original_untouched/548/1371406.jpg",
    posterSource: TVMAZE,
    genres: ["Science Fiction", "Mystery", "Thriller"],
    summary:
      "Office workers have their memories surgically split between work and home, until one team starts asking what their company really does.",
    status: "watching",
    verdict: "liked",
    rating: 4,
    notes: "Demo note: watching one episode a week to make it last. (Sample data.)",
    dateWatched: null,
    nextUp: false,
    createdAt: "2026-08-14T20:30:00Z",
  },
  {
    id: "demo-the-bear",
    externalSource: "tvmaze",
    externalId: "54198",
    title: "The Bear",
    kind: "tv",
    year: 2022,
    posterUrl: "https://static.tvmaze.com/uploads/images/original_untouched/629/1574642.jpg",
    posterSource: TVMAZE,
    genres: ["Comedy", "Drama", "Food"],
    summary:
      "A fine-dining chef comes home to Chicago to run his late brother's chaotic sandwich shop and tries to turn it into something more.",
    status: "watching",
    verdict: null,
    rating: null,
    notes: "Demo note: seasons one and two are the high point so far. (Sample data.)",
    dateWatched: null,
    nextUp: false,
    createdAt: "2026-07-05T19:00:00Z",
  },
  {
    id: "demo-shogun",
    externalSource: "tvmaze",
    externalId: "37336",
    title: "Shōgun",
    kind: "tv",
    year: 2024,
    posterUrl: "https://static.tvmaze.com/uploads/images/original_untouched/506/1265637.jpg",
    posterSource: TVMAZE,
    genres: ["Drama", "Adventure", "History"],
    summary:
      "In 1600 Japan, a shipwrecked English navigator is drawn into a lord's struggle for power against rivals on the ruling council.",
    status: "want-to-watch",
    verdict: null,
    rating: null,
    notes: "Demo note: next up once Severance catches up. (Sample data.)",
    dateWatched: null,
    nextUp: true,
    createdAt: "2026-12-01T18:30:00Z",
  },
];

/** DEMO seasons. Episode totals follow TVMaze; progress and verdicts are invented. */
export const demoSeasons: Season[] = [
  // Fleabag — both seasons complete
  { id: "demo-fleabag-s1", titleId: "demo-fleabag", seasonNumber: 1, episodesTotal: 6, episodesWatched: 6, watched: true, verdict: "liked", note: "Demo: the guinea pig café." },
  { id: "demo-fleabag-s2", titleId: "demo-fleabag", seasonNumber: 2, episodesTotal: 6, episodesWatched: 6, watched: true, verdict: "favorite", note: "Demo: \"It'll pass.\"" },

  // Dark — three seasons complete
  { id: "demo-dark-s1", titleId: "demo-dark", seasonNumber: 1, episodesTotal: 10, episodesWatched: 10, watched: true, verdict: "favorite", note: "Demo: the cave reveal." },
  { id: "demo-dark-s2", titleId: "demo-dark", seasonNumber: 2, episodesTotal: 8, episodesWatched: 8, watched: true, verdict: "liked", note: null },
  { id: "demo-dark-s3", titleId: "demo-dark", seasonNumber: 3, episodesTotal: 8, episodesWatched: 8, watched: true, verdict: "liked", note: "Demo: needed a diagram for this one." },

  // Severance — S1 done, S2 at 4 of 10, S3 upcoming (episode count unannounced)
  { id: "demo-severance-s1", titleId: "demo-severance", seasonNumber: 1, episodesTotal: 9, episodesWatched: 9, watched: true, verdict: "favorite", note: "Demo: that finale." },
  { id: "demo-severance-s2", titleId: "demo-severance", seasonNumber: 2, episodesTotal: 10, episodesWatched: 4, watched: false, verdict: null, note: "Demo: slower start than S1." },
  { id: "demo-severance-s3", titleId: "demo-severance", seasonNumber: 3, episodesTotal: null, episodesWatched: 0, watched: false, verdict: null, note: "Demo: upcoming, episode count not announced." },

  // The Bear — five seasons, mixed progress
  { id: "demo-the-bear-s1", titleId: "demo-the-bear", seasonNumber: 1, episodesTotal: 8, episodesWatched: 8, watched: true, verdict: "favorite", note: "Demo: \"Review\" in one take." },
  { id: "demo-the-bear-s2", titleId: "demo-the-bear", seasonNumber: 2, episodesTotal: 10, episodesWatched: 10, watched: true, verdict: "favorite", note: "Demo: \"Fishes\" was stressful." },
  { id: "demo-the-bear-s3", titleId: "demo-the-bear", seasonNumber: 3, episodesTotal: 10, episodesWatched: 10, watched: true, verdict: "didnt-like", note: "Demo: lost momentum." },
  { id: "demo-the-bear-s4", titleId: "demo-the-bear", seasonNumber: 4, episodesTotal: 10, episodesWatched: 6, watched: false, verdict: null, note: null },
  { id: "demo-the-bear-s5", titleId: "demo-the-bear", seasonNumber: 5, episodesTotal: 8, episodesWatched: 0, watched: false, verdict: null, note: null },

  // Shōgun — want to watch, not started
  { id: "demo-shogun-s1", titleId: "demo-shogun", seasonNumber: 1, episodesTotal: 10, episodesWatched: 0, watched: false, verdict: null, note: null },
];

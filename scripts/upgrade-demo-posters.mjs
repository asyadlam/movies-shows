#!/usr/bin/env node
/**
 * One-off: replace the six demo movies' Wikimedia posters with TMDB w500
 * posters, and link each demo movie to its TMDB id (externalSource "tmdb"),
 * so search shows them as "In your library".
 *
 *   npm run upgrade-demo-posters             # look up, verify, write lib/demo-data.ts
 *   npm run upgrade-demo-posters -- --dry-run  # look up and verify only, write nothing
 *
 * Needs TMDB_READ_ACCESS_TOKEN (preferred) or TMDB_API_KEY, from the shell or
 * .env.local. Every poster URL is fetched and must return an image before it
 * is written. Without a key the script stops before making any request.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA_FILE = path.join(ROOT, "lib", "demo-data.ts");
const TMDB = "https://api.themoviedb.org/3";
const IMAGE_BASE = "https://image.tmdb.org/t/p/w500";
const DEMO_MOVIE_IDS = [
  "demo-spirited-away",
  "demo-amelie",
  "demo-inception",
  "demo-la-la-land",
  "demo-past-lives",
  "demo-dune-part-two",
];
const dryRun = process.argv.includes("--dry-run");

const envFile = path.join(ROOT, ".env.local");
if (existsSync(envFile) && typeof process.loadEnvFile === "function") process.loadEnvFile(envFile);

const token = process.env.TMDB_READ_ACCESS_TOKEN?.trim();
const apiKey = process.env.TMDB_API_KEY?.trim();
if (!token && !apiKey) {
  console.error(
    "upgrade-demo-posters: no TMDB credentials found.\n" +
      "Set TMDB_READ_ACCESS_TOKEN (or TMDB_API_KEY) in .env.local or your shell, then run it again.\n" +
      "Nothing was requested and nothing was changed.",
  );
  process.exit(1);
}

function tmdbRequest(pathAndQuery) {
  const url = new URL(`${TMDB}${pathAndQuery}`);
  const headers = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  else url.searchParams.set("api_key", apiKey);
  return fetch(url, { headers, signal: AbortSignal.timeout(10000) });
}

const norm = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** The text of one demo title object, from `id: "..."` to its closing brace. */
function findBlock(source, id) {
  const idAt = source.indexOf(`id: "${id}",`);
  if (idAt < 0) return null;
  const start = source.lastIndexOf("{", idAt);
  const end = source.indexOf("\n  },", idAt);
  if (start < 0 || end < 0) return null;
  return { start, end, text: source.slice(start, end) };
}

async function findMovie(title, year) {
  const res = await tmdbRequest(
    `/search/movie?query=${encodeURIComponent(title)}&include_adult=false&language=en-US&page=1&primary_release_year=${year}`,
  );
  if (!res.ok) throw new Error(`TMDB search responded ${res.status}`);
  const { results = [] } = await res.json();
  const sameYear = results.filter((r) => (r.release_date ?? "").startsWith(String(year)));
  return sameYear.find((r) => norm(r.title ?? "") === norm(title)) ?? sameYear[0] ?? null;
}

async function verifyImage(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  const type = res.headers.get("content-type") ?? "";
  await res.body?.cancel();
  return res.ok && type.startsWith("image/") ? type : null;
}

let source = readFileSync(DATA_FILE, "utf8");
let updated = 0;
let failed = 0;

for (const id of DEMO_MOVIE_IDS) {
  const block = findBlock(source, id);
  const title = block?.text.match(/\btitle: "([^"]+)"/)?.[1];
  const year = Number(block?.text.match(/\byear: (\d{4})/)?.[1]);
  if (!block || !title || !year) {
    console.error(`✗ ${id}: couldn't find it in lib/demo-data.ts`);
    failed++;
    continue;
  }
  try {
    const movie = await findMovie(title, year);
    if (!movie) throw new Error(`no ${year} match on TMDB`);
    if (!movie.poster_path) throw new Error(`TMDB has no poster for "${movie.title}" (${movie.id})`);
    const posterUrl = `${IMAGE_BASE}${movie.poster_path}`;
    const type = await verifyImage(posterUrl);
    if (!type) throw new Error(`${posterUrl} did not return an image`);

    const next = block.text
      .replace(/externalSource: "[^"]*",/, `externalSource: "tmdb",`)
      .replace(/externalId: (null|"[^"]*"),/, `externalId: "${movie.id}",`)
      .replace(/posterUrl:\s*(null|"[^"]*"),/, `posterUrl: "${posterUrl}",`)
      .replace(/posterSource: [^,\n]+,/, `posterSource: "TMDB",`);
    source = source.slice(0, block.start) + next + source.slice(block.end);
    updated++;
    console.log(`✓ ${title} (${year}) → TMDB ${movie.id}, ${posterUrl} [${type}]`);
  } catch (error) {
    failed++;
    console.error(`✗ ${title} (${year}): ${error.message} — left unchanged`);
  }
}

// Drop the Wikimedia credit constant once nothing uses it (keeps lint clean).
if (!/posterSource: WIKI\b/.test(source)) {
  source = source.replace(/\nconst WIKI = [^\n]*\n/, "\n");
}

if (dryRun) {
  console.log(`\nDry run: ${updated} poster(s) verified, ${failed} problem(s). lib/demo-data.ts not changed.`);
} else if (updated > 0) {
  writeFileSync(DATA_FILE, source);
  console.log(`\nUpdated ${updated} demo movie(s) in lib/demo-data.ts (${failed} problem(s)).`);
  console.log("Run `npm test && npm run build` and check the posters before committing.");
} else {
  console.log(`\nNothing updated (${failed} problem(s)).`);
}
process.exit(failed > 0 ? 1 : 0);

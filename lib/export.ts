/**
 * Export the signed-in library as JSON (the same shape Import JSON accepts) or CSV.
 * Pure string building from already-loaded data: no network, no server route.
 */
import type { ImportEntry, ImportSeason } from "./import";
import { seasonsForTitle } from "./library";
import type { Season, Title } from "./types";

export type ExportFormat = "json" | "csv";

function createdTime(t: Title): number {
  const ms = Date.parse(t.createdAt);
  return Number.isNaN(ms) ? 0 : ms;
}

/** Oldest first, so an export then import keeps roughly the same order. */
function inAddedOrder(titles: Title[]): Title[] {
  return [...titles].sort((a, b) => createdTime(a) - createdTime(b) || a.title.localeCompare(b.title, "en"));
}

function exportSeason(s: Season): ImportSeason {
  return {
    seasonNumber: s.seasonNumber,
    episodesTotal: s.episodesTotal,
    episodesWatched: s.episodesWatched,
    watched: s.watched,
    verdict: s.verdict,
    note: s.note,
  };
}

/** The library as import entries (key order matches the README). TV titles carry their seasons. */
export function buildExportEntries(titles: Title[], seasons: Season[]): ImportEntry[] {
  return inAddedOrder(titles).map((t) => ({
    title: t.title,
    kind: t.kind,
    year: t.year,
    status: t.status,
    verdict: t.verdict,
    rating: t.rating,
    genres: [...t.genres],
    notes: t.notes,
    dateWatched: t.dateWatched,
    nextUp: t.nextUp,
    posterUrl: t.posterUrl,
    externalSource: t.externalSource,
    externalId: t.externalId,
    seasons: t.kind === "tv" ? seasonsForTitle(seasons, t.id).map(exportSeason) : [],
    ...(t.originalTitle || t.originalLanguage || t.originCountries?.length
      ? {
          originalTitle: t.originalTitle ?? null,
          originalLanguage: t.originalLanguage ?? null,
          originCountries: t.originCountries ?? [],
        }
      : {}),
  }));
}

export function exportJson(titles: Title[], seasons: Season[]): string {
  return `${JSON.stringify(buildExportEntries(titles, seasons), null, 2)}\n`;
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

export const CSV_COLUMNS = [
  "title",
  "kind",
  "year",
  "status",
  "verdict",
  "rating",
  "genres",
  "dateWatched",
  "nextUp",
  "notes",
  "seasons",
] as const;

/**
 * One CSV cell (RFC 4180): quoted when it holds a comma, quote, CR or LF, with quotes doubled.
 * Text that starts with = + - @ (or a tab / CR) gets a leading apostrophe so spreadsheets
 * don't run it as a formula; `text: false` skips that for numeric columns.
 */
export function csvCell(value: string | number | boolean | null | undefined, text = true): string {
  let s = value == null ? "" : String(value);
  if (text && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** "S1 9/9, S2 4/10" (an unannounced total shows as ?). Empty for movies / no seasons. */
export function seasonsSummary(seasons: Season[]): string {
  return [...seasons]
    .sort((a, b) => a.seasonNumber - b.seasonNumber)
    .map((s) => `S${s.seasonNumber} ${s.episodesWatched}/${s.episodesTotal ?? "?"}`)
    .join(", ");
}

export function csvRows(titles: Title[], seasons: Season[]): string[][] {
  const rows = inAddedOrder(titles).map((t) => [
    csvCell(t.title),
    csvCell(t.kind),
    csvCell(t.year, false),
    csvCell(t.status),
    csvCell(t.verdict),
    csvCell(t.rating, false),
    csvCell(t.genres.join("; ")),
    csvCell(t.dateWatched, false),
    csvCell(t.nextUp, false),
    csvCell(t.notes),
    csvCell(t.kind === "tv" ? seasonsSummary(seasonsForTitle(seasons, t.id)) : ""),
  ]);
  return [[...CSV_COLUMNS], ...rows];
}

/** CRLF-separated CSV with a UTF-8 byte-order mark so Excel reads accents correctly. */
export function exportCsv(titles: Title[], seasons: Season[]): string {
  return `\uFEFF${csvRows(titles, seasons)
    .map((r) => r.join(","))
    .join("\r\n")}\r\n`;
}

/** e.g. movies-shows-export-2026-12-22.json */
export function exportFilename(dateIso: string, format: ExportFormat): string {
  return `movies-shows-export-${dateIso}.${format}`;
}

export const EXPORT_MIME: Record<ExportFormat, string> = {
  json: "application/json;charset=utf-8",
  csv: "text/csv;charset=utf-8",
};

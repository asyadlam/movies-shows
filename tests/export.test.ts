import { describe, expect, it } from "vitest";
import {
  CSV_COLUMNS,
  buildExportEntries,
  csvCell,
  csvRows,
  exportCsv,
  exportFilename,
  exportJson,
  seasonsSummary,
} from "@/lib/export";
import { importEntryToNew, parseImportText, planImport } from "@/lib/import";
import type { Season, Title } from "@/lib/types";

const base: Title = {
  id: "t0",
  externalSource: "manual",
  externalId: null,
  title: "X",
  kind: "movie",
  year: null,
  posterUrl: null,
  posterSource: null,
  genres: [],
  summary: "",
  status: "watched",
  verdict: null,
  rating: null,
  notes: null,
  dateWatched: null,
  nextUp: false,
  createdAt: "2026-01-01T00:00:00+00:00",
};

const titles: Title[] = [
  {
    ...base,
    id: "t2",
    externalSource: "tvmaze",
    externalId: "44933",
    title: "Severance",
    kind: "tv",
    year: 2022,
    posterUrl: "https://static.tvmaze.com/uploads/images/medium_portrait/1.jpg",
    posterSource: "TVMaze",
    genres: ["Drama", "Sci-Fi"],
    summary: "not exported",
    status: "watching",
    verdict: "favorite",
    rating: 5,
    notes: "Wow.",
    createdAt: "2026-02-01T10:00:00.5+00:00",
  },
  {
    ...base,
    id: "t1",
    externalSource: "tmdb",
    externalId: "27205",
    title: "Inception",
    year: 2010,
    posterUrl: "https://image.tmdb.org/t/p/w500/x.jpg",
    posterSource: "TMDB",
    genres: ["Sci-Fi", "Action"],
    verdict: "liked",
    rating: 4,
    dateWatched: "2025-06-01",
    createdAt: "2026-01-15T09:00:00+00:00",
  },
  {
    ...base,
    id: "t3",
    title: "Amélie",
    year: 2001,
    status: "want-to-watch",
    nextUp: true,
    notes: 'Line one, with comma\nLine "two"',
    genres: ["Romance"],
    createdAt: "2026-03-01T00:00:00+00:00",
  },
];

const seasons: Season[] = [
  { id: "s2", titleId: "t2", seasonNumber: 2, episodesTotal: 10, episodesWatched: 4, watched: false, verdict: null, note: null },
  { id: "s1", titleId: "t2", seasonNumber: 1, episodesTotal: 9, episodesWatched: 9, watched: true, verdict: "favorite", note: "Perfect, \"mdr\"" },
  { id: "s3", titleId: "t2", seasonNumber: 3, episodesTotal: null, episodesWatched: 0, watched: false, verdict: null, note: null },
];

describe("JSON export", () => {
  it("lists titles oldest first with the documented keys, seasons only on TV", () => {
    const entries = buildExportEntries(titles, seasons);
    expect(entries.map((e) => e.title)).toEqual(["Inception", "Severance", "Amélie"]);
    expect(Object.keys(entries[0])).toEqual([
      "title", "kind", "year", "status", "verdict", "rating", "genres", "notes", "dateWatched",
      "nextUp", "posterUrl", "externalSource", "externalId", "seasons",
    ]);
    expect(entries[0].seasons).toEqual([]);
    expect(entries[1].seasons.map((s) => s.seasonNumber)).toEqual([1, 2, 3]);
    expect(entries[1]).not.toHaveProperty("summary");
  });

  it("round-trips through the import validator: every entry valid, nothing lost", () => {
    const parsed = parseImportText(exportJson(titles, seasons));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const plan = planImport(parsed.items, []);
    expect(plan.invalid).toEqual([]);
    expect(plan.duplicates).toBe(0);
    expect(plan.entries).toHaveLength(3);

    const byTitle = new Map(plan.entries.map((e) => [e.title, importEntryToNew(e)]));
    const sev = byTitle.get("Severance")!;
    expect(sev.title).toMatchObject({
      externalSource: "tvmaze", externalId: "44933", kind: "tv", year: 2022, status: "watching",
      verdict: "favorite", rating: 5, genres: ["Drama", "Sci-Fi"], notes: "Wow.", nextUp: false,
      posterUrl: titles[0].posterUrl,
    });
    expect(sev.seasons).toEqual([
      { seasonNumber: 1, episodesTotal: 9, episodesWatched: 9, watched: true, verdict: "favorite", note: 'Perfect, "mdr"' },
      { seasonNumber: 2, episodesTotal: 10, episodesWatched: 4, watched: false, verdict: null, note: null },
      { seasonNumber: 3, episodesTotal: null, episodesWatched: 0, watched: false, verdict: null, note: null },
    ]);
    expect(byTitle.get("Inception")!.title).toMatchObject({
      externalSource: "tmdb", externalId: "27205", rating: 4, dateWatched: "2025-06-01", verdict: "liked",
    });
    expect(byTitle.get("Amélie")!.title).toMatchObject({
      externalSource: "manual", externalId: null, status: "want-to-watch", nextUp: true,
      notes: 'Line one, with comma\nLine "two"', dateWatched: null,
    });
  });

  it("re-importing into the same library skips everything as duplicates", () => {
    const parsed = parseImportText(exportJson(titles, seasons));
    if (!parsed.ok) throw new Error("export should parse");
    const plan = planImport(parsed.items, titles);
    expect(plan.entries).toHaveLength(0);
    expect(plan.duplicates).toBe(3);
  });

  it("exports an empty library as an empty array", () => {
    expect(JSON.parse(exportJson([], []))).toEqual([]);
  });
});

describe("CSV export", () => {
  it("quotes commas, quotes and newlines and doubles inner quotes", () => {
    expect(csvCell("plain")).toBe("plain");
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("one\ntwo")).toBe('"one\ntwo"');
    expect(csvCell("one\r\ntwo")).toBe('"one\r\ntwo"');
    expect(csvCell(null)).toBe("");
    expect(csvCell(0, false)).toBe("0");
  });

  it("defuses spreadsheet formulas in text cells only", () => {
    expect(csvCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(csvCell("+1 and more")).toBe("'+1 and more");
    expect(csvCell("@cmd")).toBe("'@cmd");
    expect(csvCell("-5", false)).toBe("-5");
  });

  it("summarizes seasons like S1 9/9, S2 4/10 (unknown total as ?)", () => {
    expect(seasonsSummary(seasons)).toBe("S1 9/9, S2 4/10, S3 0/?");
    expect(seasonsSummary([])).toBe("");
  });

  it("builds one row per title under the documented header", () => {
    const rows = csvRows(titles, seasons);
    expect(rows[0]).toEqual([...CSV_COLUMNS]);
    expect(rows).toHaveLength(4);
    expect(rows[2]).toEqual([
      "Severance", "tv", "2022", "watching", "favorite", "5", "Drama; Sci-Fi", "", "false", "Wow.",
      '"S1 9/9, S2 4/10, S3 0/?"',
    ]);
  });

  it("keeps a multi-line note with commas and quotes inside one quoted cell", () => {
    const text = exportCsv(titles, seasons);
    expect(text.startsWith("\uFEFFtitle,kind,year,status,verdict,rating,genres,dateWatched,nextUp,notes,seasons\r\n")).toBe(true);
    expect(text).toContain('"Line one, with comma\nLine ""two"""');
    // Parse back with a minimal RFC 4180 reader: 4 records, 11 fields each.
    expect(parseCsv(text.slice(1))).toHaveLength(4);
    expect(parseCsv(text.slice(1)).every((r) => r.length === 11)).toBe(true);
    expect(parseCsv(text.slice(1))[3][9]).toBe('Line one, with comma\nLine "two"');
  });

  it("names files with the date", () => {
    expect(exportFilename("2026-12-22", "json")).toBe("movies-shows-export-2026-12-22.json");
    expect(exportFilename("2026-12-22", "csv")).toBe("movies-shows-export-2026-12-22.csv");
  });
});

/** Minimal CSV reader for the test (handles quoted fields, doubled quotes, CRLF). */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\r" && text[i + 1] === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; i++; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

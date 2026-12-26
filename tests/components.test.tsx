// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { GenreFilter } from "@/components/GenreFilter";
import { LanguageFilter } from "@/components/LanguageFilter";
import { TitleCard } from "@/components/TitleCard";
import { Library } from "@/components/Library";
import { StatsStrip } from "@/components/StatsStrip";
import { computeStats } from "@/lib/library";
import { LibraryMenu } from "@/components/LibraryMenu";
import { SeasonsSection } from "@/components/SeasonsSection";
import type { LibraryActions } from "@/components/useLibrary";
import type { Season, Title } from "@/lib/types";

afterEach(cleanup);

describe("GenreFilter", () => {
  const counts = [{ genre: "Comedy", count: 3 }, { genre: "Drama", count: 14 }];

  it("lists All genres plus each genre with its count, and reports a selection", () => {
    const onChange = vi.fn();
    render(<GenreFilter counts={counts} value={null} onChange={onChange} />);
    const select = screen.getByLabelText("Filter by genre") as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.text)).toEqual(["All genres", "Comedy (3)", "Drama (14)"]);
    fireEvent.change(select, { target: { value: "Drama" } });
    expect(onChange).toHaveBeenCalledWith("Drama");
    expect(screen.queryByRole("button", { name: /clear genre/i })).toBeNull();
  });

  it("shows the chosen genre with a × that resets to All", () => {
    const onChange = vi.fn();
    render(<GenreFilter counts={counts} value="Drama" onChange={onChange} />);
    expect((screen.getByLabelText("Filter by genre") as HTMLSelectElement).value).toBe("Drama");
    fireEvent.click(screen.getByRole("button", { name: /clear genre filter/i }));
    expect(onChange).toHaveBeenCalledWith(null);
  });
});

describe("LibraryMenu", () => {
  const setup = (canExport = true) => {
    const fns = { onImport: vi.fn(), onExportJson: vi.fn(), onExportCsv: vi.fn() };
    render(<LibraryMenu {...fns} canExport={canExport} />);
    return fns;
  };

  it("opens with Import JSON…, Export JSON, Export CSV and each runs its action and closes", () => {
    const fns = setup();
    expect(screen.queryByRole("menu")).toBeNull();
    for (const [label, fn] of [
      ["Import JSON…", fns.onImport],
      ["Export JSON", fns.onExportJson],
      ["Export CSV", fns.onExportCsv],
    ] as const) {
      fireEvent.click(screen.getByRole("button", { name: /^My Data/ }));
      fireEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: label }));
      expect(fn).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole("menu")).toBeNull();
    }
  });

  it("closes on Escape (focus back on the button) and on an outside click", () => {
    setup();
    const button = screen.getByRole("button", { name: /^My Data/ });
    fireEvent.click(button);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("exports are disabled for an empty library; import still works", () => {
    const fns = setup(false);
    fireEvent.click(screen.getByRole("button", { name: /^My Data/ }));
    expect((screen.getByRole("menuitem", { name: "Export JSON" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("menuitem", { name: "Import JSON…" }));
    expect(fns.onImport).toHaveBeenCalled();
  });
});

describe("SeasonsSection (simplified)", () => {
  const title = { id: "t", title: "Severance", kind: "tv", externalSource: "tvmaze", externalId: "1", status: "watching" } as Title;
  const season = (n: number, over: Partial<Season> = {}): Season => ({
    id: `s${n}`, titleId: "t", seasonNumber: n, episodesTotal: 10, episodesWatched: 0, watched: false, verdict: "favorite", note: "secret note", ...over,
  });
  const seasons = [season(1, { episodesWatched: 10, watched: true }), season(2, { episodesWatched: 5 }), season(3)];
  const ok = async () => ({ ok: true as const });
  const makeActions = () =>
    ({ patchSeason: vi.fn(ok), applySeasonChanges: vi.fn(ok), saveTitle: vi.fn(ok), refreshSeasons: vi.fn(), addSeason: vi.fn(), deleteSeason: vi.fn() }) as unknown as LibraryActions & {
      patchSeason: ReturnType<typeof vi.fn>;
      applySeasonChanges: ReturnType<typeof vi.fn>;
    };

  it("shows chips, only the current season, and no verdict or note controls", () => {
    render(<SeasonsSection title={title} seasons={seasons} actions={makeActions()} />);
    expect(screen.getByTestId("season-chip-1").textContent).toContain("S1 ✓");
    expect(screen.getByTestId("season-chip-2").textContent).toContain("S2 · E5/10");
    expect(screen.getByTestId("season-chip-3").textContent).toContain("S3");
    expect(screen.getByTestId("selected-season").textContent).toContain("Season 2 — episode 5 of 10");
    expect(screen.queryByText(/verdict/i)).toBeNull();
    expect(screen.queryByDisplayValue("secret note")).toBeNull();
    expect(screen.queryByText("secret note")).toBeNull();
    expect(screen.queryByRole("button", { name: /refresh seasons/i })?.closest("details")?.open).not.toBe(true);
    expect((screen.getByTestId("season-options") as HTMLDetailsElement).open).toBe(false);
  });

  it("the stepper changes only the selected season", () => {
    const actions = makeActions();
    render(<SeasonsSection title={title} seasons={seasons} actions={actions} />);
    fireEvent.click(screen.getByRole("button", { name: "Season 2: one episode more" }));
    expect(actions.patchSeason).toHaveBeenCalledTimes(1);
    expect(actions.patchSeason).toHaveBeenCalledWith("s2", { episodesWatched: 6, watched: false });
  });

  it("chip ✓ toggles only that season (complete / reset); verdict and note are not in the patch", () => {
    const actions = makeActions();
    render(<SeasonsSection title={title} seasons={seasons} actions={actions} />);
    fireEvent.click(screen.getByRole("button", { name: "Mark season 3 complete" }));
    expect(actions.patchSeason).toHaveBeenLastCalledWith("s3", { watched: true, episodesWatched: 10 });
    fireEvent.click(screen.getByRole("button", { name: /Season 1 is complete/ }));
    expect(actions.patchSeason).toHaveBeenLastCalledWith("s1", { episodesWatched: 0, watched: false });
    expect(actions.patchSeason).toHaveBeenCalledTimes(2);
  });

  it("tapping a chip selects that season", () => {
    render(<SeasonsSection title={title} seasons={seasons} actions={makeActions()} />);
    fireEvent.click(within(screen.getByTestId("season-chip-3")).getByRole("button", { name: "Season 3" }));
    expect(screen.getByTestId("selected-season").textContent).toContain("Season 3 — not started");
  });

  it("I'm at… on one row applies the existing position semantics in one save", async () => {
    const actions = makeActions();
    render(<SeasonsSection title={title} seasons={seasons} actions={actions} />);
    fireEvent.change(screen.getByLabelText("Season"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText(/^Episode/), { target: { value: "7" } });
    fireEvent.click(screen.getByRole("button", { name: "Set" }));
    await vi.waitFor(() => expect(actions.applySeasonChanges).toHaveBeenCalledTimes(1));
    const [, changes] = actions.applySeasonChanges.mock.calls[0];
    expect(changes).toEqual([
      { seasonId: "s2", seasonNumber: 2, patch: { episodesWatched: 7, watched: false } },
    ]);
  });

  it("picking a season in I'm at saves nothing and leaves the episode box empty until you type; Set stays disabled", () => {
    const actions = makeActions();
    render(<SeasonsSection title={title} seasons={seasons} actions={actions} />);
    fireEvent.change(screen.getByLabelText("Season"), { target: { value: "3" } });
    expect(actions.applySeasonChanges).not.toHaveBeenCalled();
    expect(actions.patchSeason).not.toHaveBeenCalled();
    expect((screen.getByLabelText(/^Episode/) as HTMLInputElement).value).toBe("");
    expect((screen.getByRole("button", { name: "Set" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/^Episode/), { target: { value: "2" } });
    expect((screen.getByRole("button", { name: "Set" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("the episode box follows the stepper (no stale number)", () => {
    const actions = makeActions();
    const { rerender } = render(<SeasonsSection title={title} seasons={seasons} actions={actions} />);
    expect((screen.getByLabelText(/^Episode/) as HTMLInputElement).value).toBe("5");
    rerender(<SeasonsSection title={title} seasons={[seasons[0], { ...seasons[1], episodesWatched: 6 }, seasons[2]]} actions={actions} />);
    expect((screen.getByLabelText(/^Episode/) as HTMLInputElement).value).toBe("6");
  });

  it("demo (no actions) is read-only: chips and the selected season, no controls", () => {
    render(<SeasonsSection title={title} seasons={seasons} />);
    expect(screen.getByTestId("selected-season").textContent).toContain("Season 2");
    expect(screen.queryByRole("button", { name: /one episode more/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Mark season/ })).toBeNull();
    expect(screen.queryByTestId("season-options")).toBeNull();
    expect(screen.queryByTestId("position-panel")).toBeNull();
  });
});

describe("LanguageFilter and card tags", () => {
  const counts = [
    { key: "en" as const, label: "English", count: 4 },
    { key: "ko" as const, label: "Korean", count: 2 },
    { key: "k-drama" as const, label: "K-drama (Korean TV)", count: 1 },
  ];

  it("lists All languages plus the languages present with counts, and K-drama under its own label", () => {
    const onChange = vi.fn();
    render(<LanguageFilter counts={counts} value={null} onChange={onChange} />);
    const select = screen.getByLabelText("Filter by language") as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.text)).toEqual(["All languages", "English (4)", "Korean (2)", "K-drama (Korean TV) (1)"]);
    fireEvent.change(select, { target: { value: "k-drama" } });
    expect(onChange).toHaveBeenCalledWith("k-drama");
  });

  it("× clears the language filter", () => {
    const onChange = vi.fn();
    render(<LanguageFilter counts={counts} value="ko" onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Clear language filter" }));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  const card = (over: Partial<Title>) =>
    ({ id: "t", title: "Parasite", kind: "movie", year: 2019, status: "watched", verdict: null, rating: null, genres: [], nextUp: false, posterUrl: null, externalSource: "tmdb", externalId: "1", ...over }) as Title;

  it("a card shows a quiet language tag and the original title when it differs", () => {
    render(<TitleCard title={card({ originalLanguage: "ko", originalTitle: "기생충" })} seasons={[]} onOpen={() => {}} />);
    expect(screen.getByTestId("language-tag").textContent).toBe("KO");
    expect(screen.getByTestId("original-title").textContent).toBe("기생충");
  });

  it("an English title has no tag and no original-title line", () => {
    render(<TitleCard title={card({ title: "Inception", originalLanguage: "en", originalTitle: null })} seasons={[]} onOpen={() => {}} />);
    expect(screen.queryByTestId("language-tag")).toBeNull();
    expect(screen.queryByTestId("original-title")).toBeNull();
  });
});

describe("Favorites tab", () => {
  const mk = (id: string, kind: "movie" | "tv", verdict: Title["verdict"], title = id) =>
    ({ id, title, kind, year: 2000, status: "watched", verdict, rating: null, genres: [], nextUp: false, posterUrl: null, externalSource: "manual", externalId: null, createdAt: "2026-01-01", notes: null, dateWatched: null, summary: "", posterSource: null }) as unknown as Title;

  it("tab row is All / Movies / TV Shows / Want to Watch / Favorites", () => {
    render(<Library titles={[mk("a", "movie", null)]} seasons={[]} />);
    const tabs = screen.getAllByRole("tab").map((t) => (t.textContent ?? "").replace(/\d+$/, ""));
    expect(tabs).toEqual(["All", "Movies", "TV Shows", "Want to Watch", "Favorites"]);
  });

  it("lists favorite movies and shows together, with the right count", () => {
    const titles = [mk("fm", "movie", "favorite", "Fav Movie"), mk("fs", "tv", "favorite", "Fav Show"), mk("ok", "movie", "liked", "Plain Movie")];
    render(<Library titles={titles} seasons={[]} />);
    const tab = screen.getByRole("tab", { name: /Favorites/ });
    expect(tab.textContent).toBe("Favorites2");
    fireEvent.click(tab);
    expect(screen.getAllByText("Fav Movie").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Fav Show").length).toBeGreaterThan(0);
    expect(screen.queryAllByText("Plain Movie")).toHaveLength(0);
  });

  it("shows a calm empty state when nothing is a favorite", () => {
    render(<Library titles={[mk("a", "movie", "liked")]} seasons={[]} />);
    fireEvent.click(screen.getByRole("tab", { name: /Favorites/ }));
    expect(screen.getByTestId("empty-results").textContent).toBe("No favorites yet. Mark a title as Favorite and it will live here.");
    expect(screen.queryByRole("button", { name: /clear search/i })).toBeNull();
  });
});

describe("Stats strip", () => {
  it("no longer shows Watched this year or Seasons completed, keeps the rest", () => {
    const stats = computeStats([], [], 2026);
    render(<StatsStrip stats={stats} />);
    expect(screen.queryByText("Watched this year")).toBeNull();
    expect(screen.queryByText("Seasons completed")).toBeNull();
    for (const l of ["Titles", "Movies watched", "TV shows", "Favorites", "Want to watch", "Average rating"]) {
      expect(screen.getByText(l)).toBeTruthy();
    }
    expect(screen.getAllByRole("term")).toHaveLength(6);
  });
});

describe("My Data menu", () => {
  it("the button is labelled My Data, not Library", () => {
    render(<LibraryMenu onImport={() => {}} onExportJson={() => {}} onExportCsv={() => {}} canExport />);
    expect(screen.getByRole("button", { name: /^My Data/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Library/ })).toBeNull();
  });
});

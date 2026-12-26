/**
 * Language awareness — pure helpers, no I/O.
 *
 * A title may carry its original title, original language (ISO 639-1 code, lowercase) and origin
 * countries (ISO 3166-1 alpha-2, uppercase). They come from TMDB (original_title / original_language)
 * and TVMaze (language name, network / web channel country) at search or match time.
 *
 * Saving them needs three columns (see docs/proposed-migration-language.sql), so storing is
 * switched on with NEXT_PUBLIC_LANGUAGE_COLUMNS=1 once that migration has been run. Everything
 * else (search, display, import matching, filters) works from whatever fields a title has.
 */
import type { Title } from "./types";

/** True once the three language columns exist in the database and the env flag is set. */
export function languageColumnsEnabled(): boolean {
  return process.env.NEXT_PUBLIC_LANGUAGE_COLUMNS === "1";
}

export interface LanguageFields {
  originalTitle?: string | null;
  originalLanguage?: string | null;
  originCountries?: string[];
}

/** The fields to save for a new/updated title: the given ones when storing is enabled, else none. */
export function storableLanguage(fields: LanguageFields): LanguageFields {
  if (!languageColumnsEnabled()) return {};
  return {
    originalTitle: fields.originalTitle ?? null,
    originalLanguage: fields.originalLanguage ?? null,
    originCountries: fields.originCountries ?? [],
  };
}

/** ISO 639-1 code -> English name (the languages worth naming; anything else shows its code). */
export const LANGUAGE_NAMES: Record<string, string> = {
  en: "English",
  fr: "French",
  ko: "Korean",
  it: "Italian",
  ja: "Japanese",
  es: "Spanish",
  de: "German",
  pt: "Portuguese",
  zh: "Chinese",
  cn: "Cantonese",
  hi: "Hindi",
  ru: "Russian",
  sv: "Swedish",
  da: "Danish",
  no: "Norwegian",
  nb: "Norwegian",
  fi: "Finnish",
  nl: "Dutch",
  pl: "Polish",
  tr: "Turkish",
  th: "Thai",
  ar: "Arabic",
  he: "Hebrew",
  el: "Greek",
  cs: "Czech",
  hu: "Hungarian",
  id: "Indonesian",
  fa: "Persian",
  uk: "Ukrainian",
  ro: "Romanian",
  is: "Icelandic",
};

/** TVMaze gives a language name ("Korean"); map it back to a code. Unknown names give null. */
export const TVMAZE_LANGUAGE_CODES: Record<string, string> = Object.fromEntries(
  Object.entries(LANGUAGE_NAMES)
    .filter(([code]) => code !== "nb" && code !== "cn")
    .map(([code, name]) => [name.toLowerCase(), code]),
);

export function languageFromTvmaze(name: string | null | undefined): string | null {
  return name ? (TVMAZE_LANGUAGE_CODES[name.trim().toLowerCase()] ?? null) : null;
}

/** A clean lowercase 2–3 letter code, or null. */
export function cleanLanguageCode(code: string | null | undefined): string | null {
  const c = code?.trim().toLowerCase();
  return c && /^[a-z]{2,3}$/.test(c) ? c : null;
}

export function cleanCountries(codes: (string | null | undefined)[] | null | undefined): string[] {
  const out: string[] = [];
  for (const raw of codes ?? []) {
    const c = raw?.trim().toUpperCase();
    if (c && /^[A-Z]{2}$/.test(c) && !out.includes(c)) out.push(c);
  }
  return out;
}

export function languageName(code: string | null | undefined): string | null {
  const c = cleanLanguageCode(code);
  return c ? (LANGUAGE_NAMES[c] ?? c.toUpperCase()) : null;
}

/** Comparison key for titles: accents and punctuation ignored ("Saint-Tropez" = "Saint Tropez"), case folded. Hangul etc. compared as-is. */
export function titleKey(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

type TitleLike = { title: string } & LanguageFields;

/** The original title, only when it is meaningfully different from the display title. */
export function distinctOriginalTitle(t: TitleLike): string | null {
  const o = t.originalTitle?.trim();
  return o && titleKey(o) !== titleKey(t.title) ? o : null;
}

/** "Original: 기생충 · Korean" — quiet line for results; null when there is nothing to add. */
export function originalLine(t: TitleLike): string | null {
  const original = distinctOriginalTitle(t);
  const lang = t.originalLanguage && cleanLanguageCode(t.originalLanguage) !== "en" ? languageName(t.originalLanguage) : null;
  const parts = [original ? `Original: ${original}` : null, lang].filter((p): p is string => !!p);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** Small card tag: "FR", "KO", "IT"… for a known non-English language; null for English or unknown. */
export function languageTag(code: string | null | undefined): string | null {
  const c = cleanLanguageCode(code);
  return c && c !== "en" ? c.toUpperCase() : null;
}

/**
 * K-drama is not a language: it is derived from origin + kind. A TV title counts when TVMaze/TMDB
 * lists Korea (KR) as an origin country; when no country is known at all, a Korean original language
 * is used instead.
 */
export function isKDrama(t: Pick<Title, "kind"> & LanguageFields): boolean {
  if (t.kind !== "tv") return false;
  const countries = t.originCountries ?? [];
  if (countries.length > 0) return countries.includes("KR");
  return cleanLanguageCode(t.originalLanguage) === "ko";
}

// ---------------------------------------------------------------------------
// Library filter
// ---------------------------------------------------------------------------

export type LanguageKey = "en" | "fr" | "ko" | "it" | "other" | "k-drama";

export const LANGUAGE_FILTER_LABELS: Record<LanguageKey, string> = {
  en: "English",
  fr: "French",
  ko: "Korean",
  it: "Italian",
  other: "Other",
  "k-drama": "K-drama",
};

const MAIN: LanguageKey[] = ["en", "fr", "ko", "it"];

/** The bucket a title's language falls in; null when its language isn't known. */
export function languageBucket(t: LanguageFields): Exclude<LanguageKey, "k-drama"> | null {
  const c = cleanLanguageCode(t.originalLanguage);
  if (!c) return null;
  return (MAIN as string[]).includes(c) ? (c as "en" | "fr" | "ko" | "it") : "other";
}

export function matchesLanguage(t: Pick<Title, "kind"> & LanguageFields, key: LanguageKey): boolean {
  return key === "k-drama" ? isKDrama(t) : languageBucket(t) === key;
}

export interface LanguageCount {
  key: LanguageKey;
  label: string;
  count: number;
}

/** Only the languages present (with counts), in a fixed order, then K-drama if any. Empty when no title has a known language. */
export function languageCounts(titles: (Pick<Title, "kind"> & LanguageFields)[]): LanguageCount[] {
  const order: LanguageKey[] = ["en", "fr", "ko", "it", "other", "k-drama"];
  return order
    .map((key) => ({
      key,
      label: key === "k-drama" ? "K-drama (Korean TV)" : LANGUAGE_FILTER_LABELS[key],
      count: titles.filter((t) => matchesLanguage(t, key)).length,
    }))
    .filter((c) => c.count > 0);
}

/** The selected language key if it still has titles, else null ("All languages"). */
export function resolveLanguage(selected: LanguageKey | null, counts: LanguageCount[]): LanguageKey | null {
  return selected && counts.some((c) => c.key === selected) ? selected : null;
}

export function filterByLanguage<T extends Pick<Title, "kind"> & LanguageFields>(titles: T[], key: LanguageKey | null): T[] {
  return key ? titles.filter((t) => matchesLanguage(t, key)) : titles;
}

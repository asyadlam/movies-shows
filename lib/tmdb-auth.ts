/**
 * TMDB credentials — server-side only. Never import this from client code,
 * and never send the key or token to the browser.
 *
 * Two supported setups (see .env.example):
 *   - TMDB_READ_ACCESS_TOKEN: v4 "API Read Access Token", sent as a Bearer header (preferred)
 *   - TMDB_API_KEY:           v3 API key, sent as the api_key query parameter
 */

export type TmdbAuth = { kind: "bearer"; token: string } | { kind: "apiKey"; key: string };

type Env = Record<string, string | undefined>;

/** Pick credentials from the environment; null when movie search isn't configured. */
export function resolveTmdbAuth(env: Env = process.env): TmdbAuth | null {
  const token = env.TMDB_READ_ACCESS_TOKEN?.trim();
  if (token) return { kind: "bearer", token };
  const key = env.TMDB_API_KEY?.trim();
  if (key) return { kind: "apiKey", key };
  return null;
}

/** Add credentials to a TMDB request: a Bearer header, or the api_key query param. */
export function authorizeTmdbRequest(
  url: string,
  auth: TmdbAuth,
): { url: string; headers: Record<string, string> } {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (auth.kind === "bearer") {
    headers.Authorization = `Bearer ${auth.token}`;
    return { url, headers };
  }
  const u = new URL(url);
  u.searchParams.set("api_key", auth.key);
  return { url: u.toString(), headers };
}

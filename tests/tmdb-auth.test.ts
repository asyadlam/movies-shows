import { describe, expect, it } from "vitest";
import { authorizeTmdbRequest, resolveTmdbAuth } from "@/lib/tmdb-auth";

const SEARCH = "https://api.themoviedb.org/3/search/movie?query=inception&include_adult=false&language=en-US&page=1";

describe("TMDB credentials", () => {
  it("is not configured when neither variable is set (or they are blank)", () => {
    expect(resolveTmdbAuth({})).toBeNull();
    expect(resolveTmdbAuth({ TMDB_READ_ACCESS_TOKEN: "  ", TMDB_API_KEY: "" })).toBeNull();
  });

  it("prefers the v4 read access token, sent as a Bearer header", () => {
    const auth = resolveTmdbAuth({ TMDB_READ_ACCESS_TOKEN: "v4-test-token", TMDB_API_KEY: "v3-test-key" });
    expect(auth).toEqual({ kind: "bearer", token: "v4-test-token" });
    const { url, headers } = authorizeTmdbRequest(SEARCH, auth!);
    expect(url).toBe(SEARCH);
    expect(headers.Authorization).toBe("Bearer v4-test-token");
  });

  it("falls back to the v3 api key, sent as the api_key query parameter", () => {
    const auth = resolveTmdbAuth({ TMDB_API_KEY: "v3-test-key" });
    const { url, headers } = authorizeTmdbRequest(SEARCH, auth!);
    expect(new URL(url).searchParams.get("api_key")).toBe("v3-test-key");
    expect(new URL(url).searchParams.get("query")).toBe("inception");
    expect(headers.Authorization).toBeUndefined();
  });
});

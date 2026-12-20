/**
 * Browser Supabase client. Uses ONLY the public anon key — there is no
 * service-role key anywhere in this project, and row-level security (see
 * supabase/schema.sql) is what keeps each user's rows private.
 *
 * If the two env vars are missing or malformed the site runs in demo mode:
 * `getSupabase()` returns null and the UI says accounts aren't configured.
 *
 * The only thing this client keeps in browser storage is Supabase's own
 * sign-in session. Library data is never stored in the browser.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// NEXT_PUBLIC_ variables must be referenced literally so Next inlines them.
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? "";

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

/** True when both env vars are present and the URL is a real URL (safe to call during render). */
export function isSupabaseConfigured(): boolean {
  return isHttpUrl(SUPABASE_URL) && SUPABASE_ANON_KEY.length > 0;
}

let client: SupabaseClient | null | undefined;

/** The shared browser client, or null when accounts aren't configured. Call from effects/handlers, not during render. */
export function getSupabase(): SupabaseClient | null {
  if (client !== undefined) return client;
  if (!isSupabaseConfigured()) {
    client = null;
    return client;
  }
  try {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
  } catch {
    client = null;
  }
  return client;
}

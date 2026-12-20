"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";

export type AuthState =
  | { status: "unconfigured" }
  | { status: "loading" }
  | { status: "signed-out"; sessionExpired: boolean }
  | { status: "signed-in"; userId: string; email: string };

export interface AuthApi {
  state: AuthState;
  /** The browser client (null when accounts aren't configured). Only set after mount. */
  client: SupabaseClient | null;
  signOut: () => Promise<void>;
  /** Drop a dead session and return to demo mode with the "session expired" note. */
  expireSession: () => Promise<void>;
  dismissExpiredNote: () => void;
  /** True after the user arrives from a password-reset email. */
  recovering: boolean;
  finishRecovery: () => void;
}

/**
 * Supabase session state: restores the session on load and reacts to
 * sign-in / sign-out without a page reload. An unexpected sign-out (expired or
 * revoked session) lands in demo mode with `sessionExpired: true`.
 */
export function useAuth(): AuthApi {
  const [state, setState] = useState<AuthState>(
    isSupabaseConfigured() ? { status: "loading" } : { status: "unconfigured" },
  );
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [recovering, setRecovering] = useState(false);
  const wasSignedIn = useRef(false);
  const signOutReason = useRef<"user" | "expired" | null>(null);

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the client only exists after mount
    setClient(supabase);
    let active = true;

    const applySession = (session: { user: { id: string; email?: string | null } } | null) => {
      if (!active) return;
      if (session) {
        wasSignedIn.current = true;
        signOutReason.current = null;
        setState({
          status: "signed-in",
          userId: session.user.id,
          email: session.user.email ?? "your account",
        });
      } else {
        const expired =
          signOutReason.current === "expired" ||
          (wasSignedIn.current && signOutReason.current !== "user");
        wasSignedIn.current = false;
        signOutReason.current = null;
        setState({ status: "signed-out", sessionExpired: expired });
      }
    };

    supabase.auth.getSession().then(({ data }) => applySession(data.session));
    // Keep this callback synchronous: calling Supabase from inside it can deadlock.
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" && active) setRecovering(true);
      applySession(session);
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const signOut = useCallback(async () => {
    signOutReason.current = "user";
    await getSupabase()?.auth.signOut();
  }, []);

  const expireSession = useCallback(async () => {
    signOutReason.current = "expired";
    // Local scope: the token is already dead, so don't depend on the network.
    await getSupabase()?.auth.signOut({ scope: "local" });
  }, []);

  const dismissExpiredNote = useCallback(
    () => setState((s) => (s.status === "signed-out" ? { status: "signed-out", sessionExpired: false } : s)),
    [],
  );
  const finishRecovery = useCallback(() => setRecovering(false), []);

  return { state, client, signOut, expireSession, dismissExpiredNote, recovering, finishRecovery };
}

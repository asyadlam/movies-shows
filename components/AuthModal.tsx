"use client";

import { useRef, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  friendlyAuthError,
  isValidEmail,
  MIN_PASSWORD_LENGTH,
  signUpLooksLikeExistingAccount,
} from "@/lib/auth-errors";
import { Sheet } from "./Sheet";
import { Field, inputClass, Notice, primaryButtonClass } from "./form-bits";

export type AuthModalMode = "sign-in" | "sign-up" | "forgot" | "set-password";

interface AuthModalProps {
  client: SupabaseClient;
  initialMode?: AuthModalMode;
  /** One-line reason shown above the form, e.g. "Sign in to save titles to your library". */
  reason?: string;
  onClose: () => void;
  /** Called after a successful sign-in / sign-up that created a session, or a password change. */
  onDone?: () => void;
}

const TITLES: Record<AuthModalMode, string> = {
  "sign-in": "Sign in",
  "sign-up": "Create your account",
  forgot: "Reset your password",
  "set-password": "Choose a new password",
};

/** Email + password sign in / sign up / password reset, in the shared Sheet. */
export function AuthModal({ client, initialMode = "sign-in", reason, onClose, onDone }: AuthModalProps) {
  const [mode, setMode] = useState<AuthModalMode>(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);

  const switchMode = (next: AuthModalMode) => {
    setMode(next);
    setError(null);
    setInfo(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setInfo(null);

    if (mode !== "set-password" && !isValidEmail(email)) {
      setError("Enter a valid email address.");
      return;
    }
    if ((mode === "sign-up" || mode === "set-password") && password.length < MIN_PASSWORD_LENGTH) {
      setError(`Use a password of at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (mode === "sign-in" && password.length === 0) {
      setError("Enter your password.");
      return;
    }

    setBusy(true);
    try {
      if (mode === "sign-in") {
        const { error: err } = await client.auth.signInWithPassword({ email: email.trim(), password });
        if (err) return setError(friendlyAuthError(err, "sign-in"));
        onDone?.();
        onClose();
      } else if (mode === "sign-up") {
        const { data, error: err } = await client.auth.signUp({ email: email.trim(), password });
        if (err) return setError(friendlyAuthError(err, "sign-up"));
        if (signUpLooksLikeExistingAccount(data.user)) {
          return setError("That email is already registered. Try signing in instead.");
        }
        if (data.session) {
          onDone?.();
          onClose();
        } else {
          setInfo("Check your email for a confirmation link, then come back and sign in.");
        }
      } else if (mode === "forgot") {
        const { error: err } = await client.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: window.location.origin,
        });
        if (err) return setError(friendlyAuthError(err, "reset-request"));
        setInfo("If that email has an account, a reset link is on its way. Check your inbox.");
      } else {
        const { error: err } = await client.auth.updateUser({ password });
        if (err) return setError(friendlyAuthError(err, "set-password"));
        onDone?.();
        onClose();
      }
    } catch (err) {
      setError(friendlyAuthError(err as { message?: string }, mode === "sign-up" ? "sign-up" : "sign-in"));
    } finally {
      setBusy(false);
    }
  };

  const submitLabel: Record<AuthModalMode, string> = {
    "sign-in": "Sign in",
    "sign-up": "Create account",
    forgot: "Send reset email",
    "set-password": "Save new password",
  };

  return (
    <Sheet
      labelledBy="auth-heading"
      onClose={onClose}
      initialFocusRef={mode === "set-password" ? undefined : emailRef}
      widthClass="sm:max-w-md"
    >
      <form onSubmit={submit} className="flex flex-col gap-4 p-5 pt-3 sm:p-7" noValidate>
        <div className="pr-10">
          <h2 id="auth-heading" className="text-2xl font-semibold text-ink">
            {TITLES[mode]}
          </h2>
          {reason && mode === "sign-in" && <p className="mt-1 text-sm text-mauve">{reason}</p>}
        </div>

        {mode !== "set-password" && (
          <Field label="Email" htmlFor="auth-email">
            <input
              id="auth-email"
              ref={emailRef}
              type="email"
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputClass}
              placeholder="you@example.com"
              disabled={busy}
            />
          </Field>
        )}

        {mode !== "forgot" && (
          <Field label={mode === "set-password" ? "New password" : "Password"} htmlFor="auth-password">
            <input
              id="auth-password"
              type="password"
              autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={inputClass}
              placeholder={mode === "sign-in" ? "Your password" : `At least ${MIN_PASSWORD_LENGTH} characters`}
              disabled={busy}
            />
          </Field>
        )}

        {error && <Notice>{error}</Notice>}
        {info && <Notice tone="info">{info}</Notice>}

        <button type="submit" disabled={busy} className={primaryButtonClass}>
          {busy ? "Please wait…" : submitLabel[mode]}
        </button>

        <div className="flex flex-col gap-2 text-sm text-mauve">
          {mode === "sign-in" && (
            <>
              <p>
                New here?{" "}
                <button type="button" onClick={() => switchMode("sign-up")} className="font-medium text-lavender hover:underline">
                  Create an account
                </button>
              </p>
              <button
                type="button"
                onClick={() => switchMode("forgot")}
                className="self-start font-medium text-lavender hover:underline"
              >
                Forgot password?
              </button>
            </>
          )}
          {mode === "sign-up" && (
            <p>
              Already have an account?{" "}
              <button type="button" onClick={() => switchMode("sign-in")} className="font-medium text-lavender hover:underline">
                Sign in
              </button>
            </p>
          )}
          {mode === "forgot" && (
            <button
              type="button"
              onClick={() => switchMode("sign-in")}
              className="self-start font-medium text-lavender hover:underline"
            >
              ← Back to sign in
            </button>
          )}
        </div>
      </form>
    </Sheet>
  );
}

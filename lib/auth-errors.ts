/**
 * Friendly messages for Supabase Auth errors. Pure, so it is unit tested.
 */

export type AuthAction = "sign-in" | "sign-up" | "reset-request" | "set-password";

interface AuthErrorLike {
  code?: string | null;
  message?: string | null;
  status?: number | null;
}

export const MIN_PASSWORD_LENGTH = 8;

export function friendlyAuthError(error: AuthErrorLike | null | undefined, action: AuthAction): string {
  const code = error?.code ?? "";
  const message = (error?.message ?? "").toLowerCase();

  if (error?.status === 0 || /failed to fetch|network|fetch failed/.test(message)) {
    return "Couldn't reach the sign-in service. Check your connection and try again.";
  }
  if (code === "invalid_credentials" || /invalid login credentials/.test(message)) {
    return "That email and password don't match. Check them and try again, or use “Forgot password”.";
  }
  if (code === "email_not_confirmed" || /email not confirmed/.test(message)) {
    return "Please confirm your email first — check your inbox for the confirmation link.";
  }
  if (code === "user_already_exists" || /already registered|already been registered/.test(message)) {
    return "That email is already registered. Try signing in instead.";
  }
  if (code === "weak_password" || /password should be|password is too|weak password/.test(message)) {
    return `That password is too weak. Use at least ${MIN_PASSWORD_LENGTH} characters, mixing letters and numbers.`;
  }
  if (code === "same_password" || /different from the old password/.test(message)) {
    return "Choose a password that's different from your current one.";
  }
  if (code === "validation_failed" || /unable to validate email|invalid email/.test(message)) {
    return "That doesn't look like a valid email address.";
  }
  if (code === "over_request_rate_limit" || code === "over_email_send_rate_limit" || error?.status === 429) {
    return "Too many attempts for now. Please wait a minute and try again.";
  }
  if (code === "signup_disabled" || /signups not allowed/.test(message)) {
    return "New sign-ups are turned off right now.";
  }
  if (code === "session_expired" || code === "session_not_found" || /session (expired|not found)/.test(message)) {
    return "Your session expired. Please sign in again.";
  }
  switch (action) {
    case "sign-up":
      return "Couldn't create your account. Please try again.";
    case "reset-request":
      return "Couldn't send the reset email. Please try again.";
    case "set-password":
      return "Couldn't update your password. Please try again.";
    default:
      return "Couldn't sign you in. Please try again.";
  }
}

/** Supabase hides "email already registered" (when confirmations are on) by returning a user with no identities. */
export function signUpLooksLikeExistingAccount(
  user: { identities?: unknown[] | null } | null | undefined,
): boolean {
  return Array.isArray(user?.identities) && user.identities.length === 0;
}

export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

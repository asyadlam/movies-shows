"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import type { Season, Title } from "@/lib/types";
import type { SeasonDraft } from "@/lib/search";
import { computeStats } from "@/lib/library";
import { localDateIso } from "@/lib/db";
import { EXPORT_MIME, exportCsv, exportFilename, exportJson, type ExportFormat } from "@/lib/export";
import type { TitleDraft } from "@/lib/add-title";
import { DemoBadge } from "./badges";
import { downloadTextFile } from "./download";
import { StatsStrip } from "./StatsStrip";
import { Library } from "./Library";
import { AddTitleModal } from "./AddTitleModal";
import { AuthModal } from "./AuthModal";
import { ImportModal } from "./ImportModal";
import { Sheet } from "./Sheet";
import { ghostButtonClass, primaryButtonClass } from "./form-bits";
import { useAuth } from "./useAuth";
import { useLibrary, type ActionResult } from "./useLibrary";

interface TrackerAppProps {
  /** The labeled sample shelf shown to signed-out visitors. Never written to any account. */
  initialTitles: Title[];
  initialSeasons: Season[];
}

const SIGN_IN_PROMPT = "Sign in to save titles to your library";

const noopSubscribe = () => () => {};

type Overlay = null | "add" | "add-gated" | "import" | "auth" | "unconfigured";

/**
 * Two modes, kept strictly apart:
 *  - Demo (signed out, or accounts not configured): the static sample shelf.
 *    Searching works; Add asks you to sign in. Nothing is saved anywhere.
 *  - Signed in: the user's own titles + seasons, loaded from and saved to
 *    Supabase (the single source of truth). Browser storage holds only
 *    Supabase's own sign-in session.
 */
export function TrackerApp({ initialTitles, initialSeasons }: TrackerAppProps) {
  const auth = useAuth();
  const signedIn = auth.state.status === "signed-in";
  const cloud = useLibrary(
    auth.client,
    auth.state.status === "signed-in" ? auth.state.userId : null,
    auth.expireSession,
  );

  const [overlay, setOverlay] = useState<Overlay>(null);
  const [openAddAfterSignIn, setOpenAddAfterSignIn] = useState(false);
  // Banner text belongs to the account (or the demo) it was shown for; it is dropped on any switch.
  const accountKey = auth.state.status === "signed-in" ? auth.state.userId : "demo";
  const [toastState, setToastState] = useState<{ text: string; key: string } | null>(null);
  if (toastState && toastState.key !== accountKey) setToastState(null);
  const toast = toastState?.text ?? null;
  const setToast = useCallback(
    (text: string | null) => setToastState(text === null ? null : { text, key: accountKey }),
    [accountKey],
  );

  const titles = signedIn ? cloud.titles : initialTitles;
  const seasons = signedIn ? cloud.seasons : initialSeasons;
  // The current year is only known on the client (the page is prerendered), so the
  // "Watched this year" stat shows a dash until then.
  const thisYear = useSyncExternalStore(
    noopSubscribe,
    () => new Date().getFullYear(),
    () => null,
  );
  const stats = useMemo(() => computeStats(titles, seasons, thisYear), [titles, seasons, thisYear]);
  const closeOverlay = useCallback(() => setOverlay(null), []);
  const closeAuth = useCallback(() => setOverlay((o) => (o === "auth" ? null : o)), []);
  const { addTitle } = cloud;

  // Signed out: the Add dialog still opens so search works; choosing a result asks you to sign in.
  const requestAdd = () => setOverlay(signedIn ? "add" : "add-gated");

  const gate = useMemo(
    () =>
      auth.state.status === "unconfigured"
        ? {
            message: "Accounts aren't configured yet, so saving is turned off — search still works.",
            onBlocked: () => setOverlay("unconfigured"),
          }
        : {
            message: SIGN_IN_PROMPT,
            onBlocked: () => {
              setOpenAddAfterSignIn(true);
              setOverlay("auth");
            },
          },
    [auth.state.status],
  );
  const blockedAdd = useCallback(
    async (): Promise<ActionResult> => ({ ok: false, error: "Please sign in first." }),
    [],
  );

  const handleAdd = useCallback(
    async (draft: TitleDraft, seasonDrafts: SeasonDraft[]): Promise<ActionResult> => {
      const result = await addTitle(draft, seasonDrafts);
      if (result.ok) {
        setOverlay(null);
        setToast(`Added “${draft.title.trim()}” to your library.`);
      }
      return result;
    },
    [addTitle, setToast],
  );

  // Client-side only, from the already-loaded library; nothing is sent anywhere.
  const exportLibrary = (format: ExportFormat) => {
    const text = format === "json" ? exportJson(cloud.titles, cloud.seasons) : exportCsv(cloud.titles, cloud.seasons);
    downloadTextFile(exportFilename(localDateIso(), format), EXPORT_MIME[format], text);
    const n = cloud.titles.length;
    setToast(`Exported ${n} ${n === 1 ? "title" : "titles"} as ${format.toUpperCase()}.`);
  };
  const canExport = cloud.status === "ready" && cloud.titles.length > 0;

  const onSignedIn = () => {
    if (openAddAfterSignIn) setOverlay("add");
    setOpenAddAfterSignIn(false);
  };

  return (
    <>
      <header className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
              Movies &amp; Shows Tracker
            </h1>
            {!signedIn && <DemoBadge />}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {signedIn && auth.state.status === "signed-in" && (
              <>
                <span className="max-w-[14rem] truncate text-sm text-mauve" data-testid="account-email">
                  {auth.state.email}
                </span>
                <button type="button" onClick={() => setOverlay("import")} className={ghostButtonClass}>
                  Import JSON
                </button>
                <button
                  type="button"
                  onClick={() => exportLibrary("json")}
                  disabled={!canExport}
                  className={ghostButtonClass}
                >
                  Export JSON
                </button>
                <button
                  type="button"
                  onClick={() => exportLibrary("csv")}
                  disabled={!canExport}
                  className={ghostButtonClass}
                >
                  Export CSV
                </button>
                <button type="button" onClick={() => void auth.signOut()} className={ghostButtonClass}>
                  Sign out
                </button>
              </>
            )}
            {auth.state.status === "signed-out" && (
              <button
                type="button"
                onClick={() => {
                  setOpenAddAfterSignIn(false);
                  setOverlay("auth");
                }}
                className={ghostButtonClass}
              >
                Sign in
              </button>
            )}
            <button
              type="button"
              onClick={requestAdd}
              className="inline-flex items-center gap-2 rounded-full bg-lavender px-5 py-2.5 text-sm font-semibold text-plum shadow-lg shadow-black/25 transition hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lavender"
            >
              <span aria-hidden="true" className="text-lg leading-none">
                +
              </span>
              Add a title
            </button>
          </div>
        </div>

        {!signedIn && (
          <p
            role="note"
            className="rounded-2xl bg-lavender/10 px-4 py-3 text-sm text-ink/90 ring-1 ring-inset ring-lavender/25"
          >
            <strong className="font-semibold text-lavender">This is sample demo data.</strong>{" "}
            Ratings, notes and progress are made up to show the design.{" "}
            {auth.state.status === "unconfigured"
              ? "Accounts aren't configured yet on this site, so saving is turned off — search still works."
              : "Search works for everyone; sign in to start your own library, saved to your account."}
          </p>
        )}

        {auth.state.status === "signed-out" && auth.state.sessionExpired && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface px-4 py-3 text-sm text-ink ring-1 ring-inset ring-lavender/30"
          >
            <span>Your session expired, so you&apos;re back in demo mode. Sign in again to see your library.</span>
            <span className="flex gap-3">
              <button
                type="button"
                onClick={() => {
                  auth.dismissExpiredNote();
                  setOpenAddAfterSignIn(false);
                  setOverlay("auth");
                }}
                className="text-xs font-medium text-lavender hover:underline"
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={auth.dismissExpiredNote}
                className="text-xs font-medium text-mauve hover:underline"
              >
                Dismiss
              </button>
            </span>
          </div>
        )}
      </header>

      {toast && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-2xl bg-surface px-4 py-3 text-sm text-ink ring-1 ring-inset ring-lavender/30"
        >
          <span>{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="shrink-0 text-xs font-medium text-lavender hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      <StatsStrip stats={stats} />

      {signedIn ? (
        <Library
          key={accountKey}
          mode="cloud"
          titles={cloud.titles}
          seasons={cloud.seasons}
          status={cloud.status}
          error={cloud.error}
          onRetry={cloud.reload}
          actions={cloud.actions}
          pendingSeasonIds={cloud.pendingSeasonIds}
          onAddClick={requestAdd}
        />
      ) : (
        <Library key={accountKey} titles={initialTitles} seasons={initialSeasons} mode="demo" />
      )}

      {overlay === "add" && signedIn && (
        <AddTitleModal titles={cloud.titles} onAdd={handleAdd} onClose={closeOverlay} />
      )}
      {overlay === "add-gated" && !signedIn && (
        <AddTitleModal titles={[]} gate={gate} onAdd={blockedAdd} onClose={closeOverlay} />
      )}
      {overlay === "import" && signedIn && (
        <ImportModal titles={cloud.titles} onImport={cloud.importEntries} onClose={closeOverlay} />
      )}
      {overlay === "auth" && auth.client && !signedIn && (
        <AuthModal
          client={auth.client}
          reason={openAddAfterSignIn ? SIGN_IN_PROMPT : "Sign in to your library."}
          onClose={closeAuth}
          onDone={onSignedIn}
        />
      )}
      {overlay === "unconfigured" && (
        <Sheet labelledBy="unconfigured-heading" onClose={closeOverlay} widthClass="sm:max-w-md">
          <div className="flex flex-col gap-3 p-5 pt-3 sm:p-7">
            <h2 id="unconfigured-heading" className="pr-10 text-2xl font-semibold text-ink">
              Accounts aren&apos;t configured yet
            </h2>
            <p className="text-sm text-mauve">
              {SIGN_IN_PROMPT}, but sign-in isn&apos;t set up on this site yet. You can still browse the demo and
              search for titles.
            </p>
            <button type="button" onClick={closeOverlay} className={`${primaryButtonClass} self-start`}>
              OK
            </button>
          </div>
        </Sheet>
      )}
      {auth.recovering && auth.client && (
        <AuthModal client={auth.client} initialMode="set-password" onClose={auth.finishRecovery} />
      )}
    </>
  );
}

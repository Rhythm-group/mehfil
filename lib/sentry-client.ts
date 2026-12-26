/**
 * Browser error reporting, switched on by NEXT_PUBLIC_SENTRY_DSN in production builds.
 * Sentry's code (about half a megabyte) is downloaded only when an error actually happens, so
 * visitors on slow connections never pay for it on a normal visit.
 */
import { PRIVATE } from "./sentry-privacy";

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
export const clientReportingEnabled = Boolean(dsn) && process.env.NODE_ENV === "production";

let sentry: Promise<typeof import("@sentry/nextjs")> | null = null;

export function reportClientError(error: unknown) {
  if (!clientReportingEnabled) return;
  sentry ??= import("@sentry/nextjs").then((Sentry) => {
    Sentry.init({
      dsn,
      environment: process.env.NEXT_PUBLIC_VERCEL_ENV || "production",
      release: process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA,
      // Errors only: no performance tracing, no session replays, nothing personal.
      tracesSampleRate: 0,
      replaysSessionSampleRate: 0,
      replaysOnErrorSampleRate: 0,
      dataCollection: PRIVATE,
      // Mehfil's own listeners do the catching, so Sentry's would report everything twice.
      integrations: (defaults) => defaults.filter((integration) => integration.name !== "GlobalHandlers"),
    });
    return Sentry;
  });
  sentry.then((Sentry) => Sentry.captureException(error instanceof Error ? error : new Error(String(error)))).catch(() => {
    /* Error tracking is optional. */
  });
}

import type { Instrumentation } from "next";
import { PRIVATE, scrubLog } from "./lib/sentry-privacy";

/** Server error tracking, tracing and logs with Sentry, switched on by NEXT_PUBLIC_SENTRY_DSN. */
export async function register() {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
  if (!dsn) return;
  const Sentry = await import("@sentry/nextjs");
  Sentry.init({
    dsn,
    environment: process.env.VERCEL_ENV || process.env.NODE_ENV,
    // Vercel sets the commit; locally there's no release.
    release: process.env.VERCEL_GIT_COMMIT_SHA,
    // Every request is traced locally so a trace is always there to look at; 1 in 10 in production.
    tracesSampleRate: process.env.NODE_ENV === "development" ? 1 : 0.1,
    // The server's own warnings and errors (database failures, emails not sent) become searchable
    // Sentry logs next to the trace they came from.
    integrations: [Sentry.consoleLoggingIntegration({ levels: ["warn", "error"] })],
    beforeSendLog: scrubLog,
    // Sentry 11 collects a lot by default; switch all of it off, because Mehfil's requests carry
    // sign-in tokens (headers), personal details (bodies) and confirmation, unsubscribe and invite
    // codes (query strings).
    dataCollection: PRIVATE,
  });
}

/** Errors Next itself catches while rendering pages or running routes. */
export const onRequestError: Instrumentation.onRequestError = async (...args) => {
  if (!process.env.NEXT_PUBLIC_SENTRY_DSN) return;
  const Sentry = await import("@sentry/nextjs");
  Sentry.captureRequestError(...args);
};

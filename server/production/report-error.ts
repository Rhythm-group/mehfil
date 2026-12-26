/**
 * Sends an unexpected server error to Sentry when NEXT_PUBLIC_SENTRY_DSN is set; otherwise does
 * nothing beyond the console log the caller already writes (Vercel keeps those). Never attaches
 * request bodies or personal details.
 */
export function reportError(error: unknown, context: string) {
  if (!process.env.NEXT_PUBLIC_SENTRY_DSN) return;
  import("@sentry/nextjs")
    .then((Sentry) => Sentry.captureException(error instanceof Error ? error : new Error(String(error)), { tags: { context } }))
    .catch(() => { /* Reporting must never break a request. */ });
}

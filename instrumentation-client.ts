/** Reports uncaught browser errors to Sentry (see lib/sentry-client.ts). */
import { clientReportingEnabled, reportClientError } from "./lib/sentry-client";

if (clientReportingEnabled) {
  window.addEventListener("error", (event) => reportClientError(event.error ?? event.message));
  window.addEventListener("unhandledrejection", (event) => reportClientError(event.reason));
}

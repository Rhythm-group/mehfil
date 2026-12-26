import type { init } from "@sentry/nextjs";

type DataCollection = NonNullable<NonNullable<Parameters<typeof init>[0]>["dataCollection"]>;

/**
 * Nothing personal leaves for Sentry: no user details, cookies, headers (sign-in tokens), request or
 * response bodies (profiles, messages), or query strings (confirmation, unsubscribe and invite codes).
 * Errors arrive with their message, stack trace and page path only.
 */
export const PRIVATE: DataCollection = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [],
  urlQueryParams: false,
};

type Log = Parameters<NonNullable<NonNullable<Parameters<typeof init>[0]>["beforeSendLog"]>>[0];

/**
 * Database errors can quote the row that clashed, e.g. `Key (phone)=(+9198…) already exists`.
 * Keep the column names and drop the values before a log line leaves for Sentry.
 */
export function scrubLog(log: Log): Log {
  return typeof log.message === "string" ? { ...log, message: log.message.replace(/\)=\([^)]*\)/g, ")=(…)") } : log;
}

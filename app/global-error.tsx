"use client";

import { useEffect } from "react";
import "./globals.css";
import { useLiveTheme } from "@/components/live/SiteChrome";
import { reportClientError } from "@/lib/sentry-client";

/**
 * Last-resort screen when a page fails to render. React keeps these errors to itself (they never
 * reach the window error listeners), so this is where they get reported. Errors from the server
 * arrive here with a digest and were already reported on the server, so they aren't sent twice.
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const [theme] = useLiveTheme();
  useEffect(() => {
    const fromServer = error instanceof Error && "digest" in error && Boolean((error as { digest?: string }).digest);
    if (!fromServer) reportClientError(error);
  }, [error]);
  return (
    <html lang="en">
      <head>
        {/* eslint-disable-next-line @next/next/no-page-custom-font -- this page replaces the root layout */}
        <link href="https://fonts.googleapis.com/css2?family=Instrument+Serif&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
      </head>
      <body>
        <title>Something went wrong | Mehfil</title>
        <div className="live-shell" data-theme={theme}>
          <header className="live-header">
            <a className="wordmark" href="/events/">mehfil<span className="flower-glyph">✳</span></a>
          </header>
          <main className="live-app">
            <div className="live-empty" role="alert">
              <h2>Something went wrong on this page.</h2>
              <p>It&apos;s not something you did, and we&apos;ve been told about it. Try again, or head back to gatherings.</p>
              <button type="button" className="primary" onClick={() => retry()}>Try again</button>
              <a className="secondary" href="/events/">Back to gatherings</a>
            </div>
          </main>
        </div>
      </body>
    </html>
  );
}

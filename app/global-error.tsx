"use client";

import { useEffect } from "react";
import { archivo } from "@/components/ui/fonts";
import Wordmark from "@/components/ui/Wordmark";
import "./globals.css";
import "./design.css";
import "./app.css";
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
    <html lang="en" className={archivo.variable}>
      <body>
        <title>Something went wrong | Mehfil</title>
        <div className="live-shell" data-theme={theme}>
          <header className="live-header"><a className="live-home" href="/" aria-label="Mehfil home"><Wordmark /></a></header>
          <main className="live-app"><div className="mf pg pg-done" role="alert">
            <h1>That didn&apos;t load</h1>
            <p>It&apos;s our fault, not yours, and we&apos;ve been told about it.</p>
            <div className="ca-buttons">
              <button type="button" className="mf-btn" onClick={() => retry()}>Try again</button>
              <a className="mf-btn mf-btn--quiet" href="/">Go to the start</a>
            </div>
          </div></main>
        </div>
      </body>
    </html>
  );
}

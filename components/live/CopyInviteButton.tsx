"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Copies a gathering's invite link and confirms right on the button, so feedback is visible
 * wherever the button is on the page. If the browser blocks clipboard access, the link is
 * shown selected so it can be copied by hand.
 */
export default function CopyInviteButton({ eventId, primary = false }: { eventId: string; primary?: boolean }) {
  const [status, setStatus] = useState<"idle" | "copied" | "manual">("idle");
  const inputRef = useRef<HTMLInputElement>(null);
  const url = typeof window === "undefined" ? "" : `${window.location.origin}/r/${encodeURIComponent(eventId)}?join=1`;

  useEffect(() => {
    if (status !== "copied") return;
    const timer = window.setTimeout(() => setStatus("idle"), 2500);
    return () => window.clearTimeout(timer);
  }, [status]);

  useEffect(() => { if (status === "manual") inputRef.current?.select(); }, [status]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setStatus("copied");
    } catch {
      setStatus("manual");
    }
  };

  return <span className="live-copy">
    <button type="button" className={`${primary ? "primary" : "secondary"} live-copy-button`} data-copied={status === "copied" || undefined} onClick={() => void copy()}>
      {status === "copied" ? <><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>Link copied</> : "Copy invite link"}
    </button>
    <span className="live-sr-only" role="status">{status === "copied" ? "Invite link copied to the clipboard" : ""}</span>
    {status === "manual" && <label className="live-copy-manual">
      Your browser blocked copying. Select and copy this link:
      <input ref={inputRef} readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
    </label>}
  </span>;
}

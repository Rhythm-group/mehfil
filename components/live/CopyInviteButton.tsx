"use client";

import { useEffect, useRef, useState } from "react";

/**
 * On phones, opens the share sheet (WhatsApp, Messages…). Elsewhere, copies a gathering's invite link and confirms right on the button, so feedback is visible
 * wherever the button is on the page. If the browser blocks clipboard access, the link is
 * shown selected so it can be copied by hand. `icon` is the round button on a cover photo.
 */
export default function CopyInviteButton({ eventId, title, primary = false, icon = false }: { eventId: string; title?: string; primary?: boolean; icon?: boolean }) {
  const [status, setStatus] = useState<"idle" | "copied" | "manual">("idle");
  // Decided after load so the server and first client render match.
  const [canShare, setCanShare] = useState(false);
  useEffect(() => {
    setCanShare(typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches);
  }, []);
  const inputRef = useRef<HTMLInputElement>(null);
  const url = typeof window === "undefined" ? "" : `${window.location.origin}/r/${encodeURIComponent(eventId)}?join=1`;

  useEffect(() => {
    if (status !== "copied") return;
    const timer = window.setTimeout(() => setStatus("idle"), 2500);
    return () => window.clearTimeout(timer);
  }, [status]);

  useEffect(() => { if (status === "manual") inputRef.current?.select(); }, [status]);

  const copy = async () => {
    if (canShare) {
      try {
        await navigator.share({ title: title || "A gathering on Mehfil", text: title ? `Join me at ${title} on Mehfil` : "Join this gathering on Mehfil", url });
        return;
      } catch (error) {
        if ((error as Error)?.name === "AbortError") return; // Closed the share sheet.
        // Sharing failed for another reason: fall back to copying.
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setStatus("copied");
    } catch {
      setStatus("manual");
    }
  };

  const label = canShare ? "Share invite" : "Copy invite link";
  return <span className="live-copy">
    <button type="button" className={icon ? "ev-round" : `mf-btn${primary ? "" : " mf-btn--quiet"} live-copy-button`} aria-label={icon && status !== "copied" ? label : undefined} data-copied={status === "copied" || undefined} onClick={() => void copy()}>
      {status === "copied" ? <><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>Link copied</>
        : icon ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4M8 7.5l4-4 4 4M5 12v7h14v-7" /></svg> : label}
    </button>
    <span className="live-sr-only" role="status">{status === "copied" ? "Invite link copied to the clipboard" : ""}</span>
    {status === "manual" && <label className="live-copy-manual">
      Your browser blocked copying. Select and copy this link:
      <input ref={inputRef} readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
    </label>}
  </span>;
}

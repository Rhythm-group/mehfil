"use client";

import { useEffect, useId, useRef, useState } from "react";
import { livePost } from "@/lib/api/live";
import { noticeCopy } from "@/lib/notification-copy";
import { useLive } from "./LiveContext";

function timeAgo(iso: string, now = Date.now()) {
  const minutes = Math.round((now - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  if (hours < 48) return "Yesterday";
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
}

/** News about the user's requests and gatherings, in the header. Opening it marks everything read. */
export default function NotificationBell() {
  const { state, setState, linkTo } = useLive();
  const settings = linkTo("profile");
  const [open, setOpen] = useState(false);
  // Notices that were new when the panel opened keep their dot until it closes.
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const panelId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const unread = state.notifications.filter((n) => !n.read).length;

  useEffect(() => {
    if (!open) return;
    panel.current?.focus();
    const close = (returnFocus: boolean) => { setOpen(false); if (returnFocus) button.current?.focus(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(true); };
    const onPointer = (e: PointerEvent) => {
      if (!panel.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) close(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onPointer); };
  }, [open]);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    setFresh(next ? new Set(state.notifications.filter((n) => !n.read).map((n) => n.id)) : new Set());
    if (next && unread) {
      // Shown as read straight away; the server catches up in the background.
      setState((current) => ({ ...current, notifications: current.notifications.map((n) => ({ ...n, read: true })) }));
      livePost("/notifications/read", {}).catch(() => { /* Marked read again next time it opens. */ });
    }
  };

  return <div className="live-bell">
    <button ref={button} type="button" className="live-bell-button" aria-expanded={open} aria-controls={panelId}
      aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} onClick={toggle}>
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15Z" /><path d="M10 20.5a2.2 2.2 0 0 0 4 0" /></svg>
      {unread > 0 && <span className="live-bell-count" aria-hidden="true">{unread > 9 ? "9+" : unread}</span>}
    </button>
    {open && <div ref={panel} id={panelId} className="mf live-bell-panel" role="region" aria-label="Notifications" tabIndex={-1}>
      <h2>Notifications</h2>
      {state.notifications.length ? <ul>
        {state.notifications.map((notice) => {
          const copy = noticeCopy(notice.kind, notice.data);
          // A notice whose gathering no longer exists leads to Discover.
          const link = notice.eventId ? linkTo(copy.view, copy.view === "discover" ? "" : notice.eventId) : linkTo("discover");
          return <li key={notice.id}>
            <a href={link.href} data-unread={fresh.has(notice.id) || undefined} onClick={(e) => { setOpen(false); link.onClick(e); }}>
              <strong>{fresh.has(notice.id) && <span className="live-sr-only">New: </span>}{copy.title}</strong>
              <span>{copy.body}</span>
              <time dateTime={notice.createdAt}>{timeAgo(notice.createdAt)}</time>
            </a>
          </li>;
        })}
      </ul> : <p className="live-bell-empty">Nothing yet. When a host replies, a place opens up or a gathering is coming up, you&apos;ll see it here.</p>}
      <a className="live-bell-settings" href={`${settings.href}#notifications`} onClick={(e) => {
        setOpen(false);
        settings.onClick(e);
        if (!e.defaultPrevented) return; // Opened in a new tab.
        window.history.replaceState(null, "", `${settings.href}#notifications`);
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      }}>Notification settings</a>
    </div>}
  </div>;
}

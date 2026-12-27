"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/live/Art";

export type NoticeData = { id: number; text: string; tone: "info" | "error"; stays?: boolean };

/** Long enough to read: about 5 seconds for a short message, more for long ones and problems. */
export const noticeTime = ({ text, tone }: Pick<NoticeData, "text" | "tone">) => Math.min(tone === "error" ? 20_000 : 12_000, (tone === "error" ? 8000 : 4000) + text.length * 50);

/** A short message that floats over the page and leaves by itself. It waits while it's pointed at, focused, or the tab is hidden. */
export default function Notice({ notice, onClose }: { notice: NoticeData; onClose: () => void }) {
  const [held, setHeld] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const look = () => setHidden(document.visibilityState === "hidden");
    look();
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, []);
  useEffect(() => {
    if (notice.stays || held || hidden || leaving) return;
    const timer = window.setTimeout(() => setLeaving(true), noticeTime(notice));
    return () => window.clearTimeout(timer);
  }, [notice, held, hidden, leaving]);
  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => close.current(), 200); // As long as notice-out in motion.css.
    return () => window.clearTimeout(timer);
  }, [leaving]);

  const error = notice.tone === "error";
  return <div className={`live-notice${error ? " live-notice--error" : ""}`} role={error ? "alert" : "status"} data-leaving={leaving || undefined}
    onPointerEnter={(e) => { if (e.pointerType === "mouse") setHeld(true); }} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
    {error && <svg className="live-notice-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5h.01" /></svg>}
    <p>{notice.text}</p>
    <button type="button" onClick={() => setLeaving(true)} aria-label="Dismiss message"><Icon name="close" size={18} /></button>
  </div>;
}

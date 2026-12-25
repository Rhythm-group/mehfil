"use client";

import type { Event } from "@/types/domain";
import { googleCalendarLink, icsFile } from "@/lib/calendar";

/** For confirmed guests and the host: Google Calendar, or an .ics file for any other calendar app. */
export default function AddToCalendar({ event }: { event: Event }) {
  const url = typeof window === "undefined" ? "" : `${window.location.origin}/r/${encodeURIComponent(event.id)}`;
  const download = () => {
    const blob = new Blob([icsFile(event, url)], { type: "text/calendar;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `${event.title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 60) || "gathering"}.ics`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  return <div className="live-calendar" role="group" aria-label="Add to your calendar">
    <span className="live-calendar-label">Add to calendar:</span>
    <a className="live-link-button" href={googleCalendarLink(event, url)} target="_blank" rel="noopener noreferrer">Google Calendar<span className="live-sr-only"> (opens in a new tab)</span></a>
    <button type="button" className="live-link-button" onClick={download}>Apple, Outlook or other (.ics)</button>
  </div>;
}

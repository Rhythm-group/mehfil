"use client";

import Cover from "@/components/ui/Cover";
import { timeLabel } from "@/lib/formatters";
import { eventHasEnded, owesNow } from "@/lib/plans";
import type { Event } from "@/types/domain";
import { Icon } from "./Art";
import { paymentSummary } from "./Payments";
import { directionsTo } from "./VenueMap";
import { useLive } from "./LiveContext";

/** "Starts in 2 h 15 min", "Starts in 20 min", or "Happening now". */
function countdown(event: Event, nowTime: string) {
  const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const left = mins(event.time) - mins(nowTime);
  if (left <= 0) return "Happening now";
  return left < 60 ? `Starts in ${left} min` : `Starts in ${Math.floor(left / 60)} h${left % 60 ? ` ${left % 60} min` : ""}`;
}

/**
 * Gatherings happening today, at the top of My gatherings, Discover and Host studio: when, where,
 * and the next thing to do. Gone once the gathering ends.
 */
export default function TodayCard({ role }: { role: "guest" | "host" }) {
  const { state, userId, today, nowTime, go } = useLive();
  if (!userId) return null;
  const mine = new Map(state.requests.filter((r) => r.user === userId && r.status === "approved").map((r) => [r.eventId, r]));
  const todays = state.events
    .filter((e) => e.date === today && e.status !== "cancelled" && !eventHasEnded(e, today, nowTime) && (role === "host" ? e.host === userId : mine.has(e.id)))
    .sort((a, b) => a.time.localeCompare(b.time));
  if (!todays.length) return null;

  return <>{todays.map((event, index) => {
    const revealed = !event.address.startsWith("Exact address is shared");
    const guests = state.requests.filter((r) => r.eventId === event.id && r.status === "approved");
    const arrived = guests.filter((r) => r.checkedIn).length;
    const directions = event.venuePoint ? directionsTo(event.venuePoint) : revealed ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(event.address)}` : "";
    const request = role === "guest" ? mine.get(event.id) : undefined;
    const due = request && owesNow({ request, event }) && request.payment;
    // One orange button: the first gathering's next step.
    const lead = index ? "mf-btn mf-btn--quiet" : "mf-btn";
    return <section key={event.id} className="mf td" aria-labelledby={`today-${event.id}`}>
      <Cover event={event} thumbnail />
      <div className="td-when">
        <p>{role === "host" ? "You're hosting today" : "Today"}, {timeLabel(event.time)}–{timeLabel(event.end)}</p>
        <p className="td-count">{countdown(event, nowTime)}</p>
      </div>
      <div className="td-what">
        <h2 id={`today-${event.id}`}>{event.title}</h2>
        <p>{revealed ? event.address : `${event.area}${event.city && event.city !== event.area ? `, ${event.city}` : ""}`}</p>
        {role === "host" && <p>{guests.length ? <><strong>{arrived} of {guests.length}</strong> {guests.length === 1 ? "guest" : "guests"} arrived</> : "No confirmed guests yet"}</p>}
        {due && <p><strong>{paymentSummary(due, event.hostInfo?.name)}</strong></p>}
      </div>
      <div className="td-actions">
        {role === "host" ? <button type="button" className={lead} onClick={() => go("checkin", event.id)}>Door check-in</button>
          : <>
            {due && <button type="button" className={lead} onClick={() => go("event", event.id)}>Pay now</button>}
            <button type="button" className={due ? "mf-btn mf-btn--quiet" : lead} onClick={() => go("pass", event.id)}><Icon name="ticket" />Entry pass</button>
          </>}
        {directions && <a className="mf-btn mf-btn--quiet" href={directions} target="_blank" rel="noopener noreferrer"><Icon name="pin" />Directions<span className="live-sr-only"> (opens Google Maps in a new tab)</span></a>}
        <button type="button" className="mf-btn mf-btn--quiet" onClick={() => go("room", event.id)}><Icon name="chat" />Room</button>
      </div>
    </section>;
  })}</>;
}

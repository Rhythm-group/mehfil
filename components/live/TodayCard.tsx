"use client";

import { timeLabel } from "@/lib/formatters";
import type { Event } from "@/types/domain";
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
  const confirmed = new Set(state.requests.filter((r) => r.user === userId && r.status === "approved").map((r) => r.eventId));
  const todays = state.events
    .filter((e) => e.date === today && e.status !== "cancelled" && e.end > nowTime && (role === "host" ? e.host === userId : confirmed.has(e.id)))
    .sort((a, b) => a.time.localeCompare(b.time));
  if (!todays.length) return null;

  return <>{todays.map((event) => {
    const revealed = !event.address.startsWith("Exact address is shared");
    const guests = state.requests.filter((r) => r.eventId === event.id && r.status === "approved");
    const arrived = guests.filter((r) => r.checkedIn).length;
    const directions = event.venuePoint ? directionsTo(event.venuePoint) : revealed ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(event.address)}` : "";
    return <section key={event.id} className="live-today" aria-labelledby={`today-${event.id}`}>
      <p className="live-today-kicker">{role === "host" ? "You're hosting today" : "Today"} · {countdown(event, nowTime)}</p>
      <h2 id={`today-${event.id}`}>{event.title}</h2>
      <p className="live-today-when">{timeLabel(event.time)}–{timeLabel(event.end)} IST</p>
      <p className="live-today-where">{revealed ? event.address : `${event.area}${event.city ? `, ${event.city}` : ""}`}</p>
      {role === "host" && <p className="live-today-arrivals"><strong>{arrived} of {guests.length}</strong> {guests.length === 1 ? "guest" : "guests"} arrived</p>}
      <div className="live-today-actions">
        {role === "host"
          ? <button type="button" className="primary" onClick={() => go("checkin", event.id)}>Door check-in</button>
          : <button type="button" className="primary" onClick={() => go("pass", event.id)}>Entry pass</button>}
        {directions && <a className="secondary" href={directions} target="_blank" rel="noopener noreferrer">Directions<span className="live-sr-only"> (opens Google Maps in a new tab)</span></a>}
        <button type="button" className="secondary" onClick={() => go("room", event.id)}>Room</button>
      </div>
    </section>;
  })}</>;
}

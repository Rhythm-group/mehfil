"use client";

import TodayCard from "@/components/live/TodayCard";
import type { Event } from "@/types/domain";
import { dateLabel } from "@/lib/formatters";
import { EmptyIcon, useLive } from "@/components/live/LiveContext";
import { eventHasStarted, requestStatusText } from "@/lib/live-flow";
import { paymentSummary } from "@/components/live/Payments";

export default function PlansView() {
  const { state, profile, userId, today, nowTime, go, goThroughProfile } = useLive();
  const started = (item: Event) => eventHasStarted(item.date, item.time, today, nowTime);
  const plans = state.requests
    .filter((request) => request.user === userId)
    .map((request) => ({ request, item: state.events.find((e) => e.id === request.eventId) }))
    .filter((entry): entry is { request: typeof entry.request; item: Event } => Boolean(entry.item))
    // Upcoming first (soonest first), then past gatherings (most recent first).
    .sort((a, b) => started(a.item) === started(b.item)
      ? started(a.item) ? b.item.date.localeCompare(a.item.date) : a.item.date.localeCompare(b.item.date)
      : started(a.item) ? 1 : -1);

  return <section className="live-panel"><h1>My gatherings</h1>
    <TodayCard role="guest" />
    {!profile && <><p>Sign in to see your requests, confirmed places, and entry passes.</p><button className="primary" onClick={() => goThroughProfile("plans", "")}>Sign in</button></>}
    {plans.map(({ request, item }) => <div className="live-plan" key={request.id}>
      <div>
        <span className="eyebrow">{dateLabel(item.date)} · {item.city}</span>
        <h2>{item.title}</h2>
        <p>{item.status === "cancelled" ? "Gathering cancelled" : started(item) && ["pending", "waitlisted"].includes(request.status) ? "Place was not confirmed" : requestStatusText(request)}</p>
        {request.payment && paymentSummary(request.payment, item.hostInfo?.name) && <p className="live-plan-pay" data-state={request.payment.status}>{paymentSummary(request.payment, item.hostInfo?.name)}</p>}
      </div>
      <div className="live-plan-actions">
        {request.status === "approved" && request.payment?.status === "due" && item.status !== "cancelled" && <button className="primary" onClick={() => go("event", item.id)}>Pay now</button>}
        <button className="secondary" onClick={() => go("event", item.id)}>Details</button>
        {request.status === "approved" && item.status !== "cancelled" && <><button className="secondary" onClick={() => go("room", item.id)}>Room</button><button className="secondary" onClick={() => go("pass", item.id)}>Pass</button></>}
      </div>
    </div>)}
    {profile && !plans.length && <div className="live-empty"><EmptyIcon /><h2>No gatherings yet</h2><p>When you request or reserve a place, it shows up here with its status and entry pass.</p><button className="primary" onClick={() => go("discover", "")}>Explore gatherings</button></div>}
  </section>;
}

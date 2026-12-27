"use client";

import { useState } from "react";
import TodayCard from "@/components/live/TodayCard";
import Cover from "@/components/ui/Cover";
import { Icon } from "@/components/live/Art";
import { useLive } from "@/components/live/LiveContext";
import { paymentSummary } from "@/components/live/Payments";
import { dateLabel, timeLabel } from "@/lib/formatters";
import { eventHasEnded, groupPlans, owesNow, planStatus, type Plan } from "@/lib/plans";

const PAST_SHOWN = 4;

/** Everything the user asked to join: today first, then what needs paying, what's coming up, and what's behind them. */
export default function PlansView() {
  const { state, profile, signedIn, userId, today, nowTime, busy, run, reload, linkTo, goThroughProfile } = useLive();
  const [allPast, setAllPast] = useState(false);

  if (!profile) {
    return <section className="mf mg">
      <h1>My gatherings</h1>
      {signedIn ? <div className="disc-empty">
        <p>We couldn&apos;t load your gatherings. Your places are safe.</p>
        <button className="mf-btn" disabled={busy} onClick={() => void run(reload, "")}>{busy ? "Trying" : "Try again"}</button>
      </div> : <div className="disc-empty">
        <img className="empty-photo" src="/images/landing/tiffin.webp" alt="" />
        <p>Sign in to see your requests, confirmed places and entry passes.</p>
        <button className="mf-btn" onClick={() => goThroughProfile("plans", "")}>Sign in</button>
      </div>}
    </section>;
  }

  const groups = groupPlans(state, userId, today, nowTime);
  const nothingAhead = !groups.today.length && !groups.toPay.length && !groups.comingUp.length && !groups.waiting.length;
  const hosting = state.events.filter((e) => e.host === userId && e.status !== "cancelled" && !eventHasEnded(e, today, nowTime)).length;
  // One orange button on the page. Today's comes first, then the payment due soonest.
  const lead = groups.today.length ? undefined : groups.toPay[0];

  return <section className="mf mg">
    <h1>My gatherings</h1>
    <TodayCard role="guest" />
    <PlanList title="Pay to keep your place" plans={groups.toPay} lead={lead} />
    <PlanList title="Coming up" plans={groups.comingUp} />
    <PlanList title="Waiting for an answer" plans={groups.waiting} />
    {nothingAhead && <div className="disc-empty">
      <img className="empty-photo" src="/images/landing/tiffin.webp" alt="" />
      <h2>{groups.past.length ? "Nothing coming up" : "No gatherings yet"}</h2>
      <p>{groups.past.length ? "Your next one could be this week." : "Ask to join one, and your place, its room and your entry pass show up here."}</p>
      <a className="mf-btn" {...linkTo("discover")}>Find a gathering</a>
    </div>}
    {hosting > 0 && <p className="mg-hosting">You&apos;re hosting {hosting === 1 ? "a gathering" : `${hosting} gatherings`}. <a {...linkTo("host")}>Open Host studio</a></p>}
    <PlanList title="Past and closed" plans={allPast ? groups.past : groups.past.slice(0, PAST_SHOWN)} quiet />
    {!allPast && groups.past.length > PAST_SHOWN && <button type="button" className="mf-btn mf-btn--quiet mg-more" onClick={() => setAllPast(true)}>Show all {groups.past.length}</button>}
  </section>;
}

function PlanList({ title, plans, lead, quiet }: { title: string; plans: Plan[]; lead?: Plan; quiet?: boolean }) {
  if (!plans.length) return null;
  return <section className="mg-group" data-quiet={quiet || undefined}>
    <h2>{title}</h2>
    <ul>{plans.map((plan) => <PlanRow key={plan.request.id} plan={plan} lead={plan === lead} />)}</ul>
  </section>;
}

const statusIcon = { good: "check", wait: "clock", bad: "close", plain: undefined } as const;

function PlanRow({ plan, lead }: { plan: Plan; lead: boolean }) {
  const { today, nowTime, go, linkTo } = useLive();
  const { request, event } = plan;
  const status = planStatus(plan, today, nowTime);
  const icon = statusIcon[status.tone];
  const money = request.payment && paymentSummary(request.payment, event.hostInfo?.name);
  const ended = eventHasEnded(event, today, nowTime);
  const going = request.status === "approved" && event.status !== "cancelled";
  const due = owesNow(plan) && !ended;
  const owed = ["refund_due", "refund_pending", "refund_failed"].includes(request.payment?.status || "");

  return <li className="mg-row">
    <Cover event={event} date={event.date} thumbnail />
    <div className="mg-text">
      <h3><a {...linkTo("event", event.id)}>{event.title}</a></h3>
      <p>{dateLabel(event.date)}, {timeLabel(event.time)} · {event.area}{event.city && event.city !== event.area ? `, ${event.city}` : ""}</p>
      {!due && <p className="mg-status" data-tone={status.tone}>{icon && <Icon name={icon} size={18} />}<span>{status.text}</span></p>}
      {money && <p className={due || owed ? "mg-status" : undefined}>{money}</p>}
    </div>
    <RowActions>
      {due && <button type="button" className={`mf-btn mf-btn--small${lead ? "" : " mf-btn--quiet"}`} aria-label={`Pay now, ${event.title}`} onClick={() => go("event", event.id)}>Pay now</button>}
      {!ended && request.friendToken && event.status !== "cancelled" && <button type="button" className="mf-btn mf-btn--quiet mf-btn--small" aria-label={`Send +1 link, ${event.title}`} onClick={() => go("event", event.id)}>Send +1 link</button>}
      {going && !ended && !due && <button type="button" className="mf-btn mf-btn--quiet mf-btn--small" aria-label={`Pass, ${event.title}`} onClick={() => go("pass", event.id)}><Icon name="ticket" />Pass</button>}
      {/* Feedback opens the day after, for people who were checked in. */}
      {going && request.checkedIn && event.date < today && <button type="button" className="mf-btn mf-btn--quiet mf-btn--small" aria-label={`Feedback, ${event.title}`} onClick={() => go("reviews", event.id)}>Feedback</button>}
      {going && !event.messagesDeletedAt && <button type="button" className="mf-btn mf-btn--quiet mf-btn--small" aria-label={`Room, ${event.title}`} onClick={() => go("room", event.id)}><Icon name="chat" />Room</button>}
    </RowActions>
  </li>;
}

function RowActions({ children }: { children: React.ReactNode[] }) {
  return children.some(Boolean) ? <div className="mg-actions">{children}</div> : null;
}

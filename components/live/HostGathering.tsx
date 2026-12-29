"use client";

import { useRef, useState } from "react";
import Cover from "@/components/ui/Cover";
import { livePost } from "@/lib/api/live";
import { dateLabel, timeLabel } from "@/lib/formatters";
import { cancelMeans, inOurWords, refundOpen, removeMeans } from "@/lib/hosting";
import { eventHasStarted } from "@/lib/live-flow";
import { eventHasEnded } from "@/lib/plans";
import type { Event, Request } from "@/types/domain";
import { Icon, SeatDots } from "./Art";
import Avatar from "./Avatar";
import ConfirmAction from "./ConfirmAction";
import CopyInviteButton from "./CopyInviteButton";
import { useLive } from "./LiveContext";
import { HostPayment } from "./Payments";
import ShareCard from "./ShareCard";

const nameOf = (r?: Request) => r?.guestName || "Guest";
const first = (r?: Request) => nameOf(r).split(" ")[0];

/** One gathering, for its host: who wants to join, who's going, money to sort out, and calling it off. */
export default function HostGathering({ id }: { id: string }) {
  const { state, userId, today, nowTime, run, go, linkTo } = useLive();
  const people = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const event = state.events.find((e) => e.id === id && e.host === userId);
  const back = <a className="ev-round hm-back" {...linkTo("host")}><Icon name="back" />Host studio</a>;
  if (!event) return <section className="mf hm-page">{back}<div className="disc-empty"><h1>Gathering not found</h1><p>It isn&apos;t one you host, or it has been removed.</p></div></section>;

  const all = state.requests.filter((r) => r.eventId === event.id);
  const cancelled = event.status === "cancelled";
  const over = cancelled || eventHasEnded(event, today, nowTime);
  const started = eventHasStarted(event.date, event.time, today, nowTime);
  const open = !cancelled && !started;
  const asking = open ? all.filter((r) => r.status === "pending" && !r.companionOf) : [];
  // A +1 is listed right under the guest who invited them.
  const byId = new Map(all.map((r) => [r.id, r]));
  const party = (r: Request) => `${r.companionOf ? nameOf(byId.get(r.companionOf)) : nameOf(r)} ${r.companionOf || r.id} ${r.companionOf ? 1 : 0}`;
  const going = all.filter((r) => r.status === "approved").sort((a, b) => party(a).localeCompare(party(b)));
  const shown = going.filter((r) => nameOf(r).toLowerCase().includes(query.trim().toLowerCase()));
  const waitlisted = open ? all.filter((r) => r.status === "waitlisted" && !r.companionOf) : [];
  const refunds = all.filter(refundOpen);
  const places = event.capacity - 1;
  const taken = going.reduce((total, r) => total + (r.seats ?? 1), 0);
  const arrived = going.filter((r) => r.checkedIn).length;
  const isToday = !over && event.date === today;

  const act = async (path: () => Promise<{ status?: string }>, message: string | ((r: { status?: string }) => string)) => {
    const done = await run(() => path().catch((error) => { throw inOurWords(error); }), message);
    if (done) people.current?.focus({ preventScroll: true }); // The row that had focus is gone.
    return done;
  };
  const decide = (request: Request, status: "approved" | "declined" | "removed", message: string | ((r: { status?: string }) => string)) =>
    act(() => livePost(`/requests/${request.id}/status`, { status }), message);
  const block = (request: Request) => act(() => livePost(`/people/${encodeURIComponent(request.user)}/block`, {}), `${first(request)} is blocked. They aren't told.`);

  return <article className="mf hm-page">
    {back}
    <header className="hm-head">
      <Cover event={event} thumbnail />
      <div>
        <h1>{event.title}</h1>
        <p>{dateLabel(event.date)}, {timeLabel(event.time)} to {timeLabel(event.end)}, {event.area}</p>
      </div>
    </header>
    <div className="hm-tools">
      {isToday && <button type="button" className="mf-btn" onClick={() => go("checkin", event.id)}><Icon name="scan" />Door check-in</button>}
      {open && <button type="button" className="mf-btn mf-btn--quiet" onClick={() => go("create", `edit:${event.id}`)}><Icon name="edit" />Edit</button>}
      {!cancelled && !event.messagesDeletedAt && <button type="button" className="mf-btn mf-btn--quiet" onClick={() => go("room", event.id)}><Icon name="chat" />Room</button>}
      {!cancelled && over && arrived > 0 && event.date < today && <button type="button" className="mf-btn mf-btn--quiet" onClick={() => go("reviews", event.id)}><Icon name="star" />Feedback</button>}
      {over && <button type="button" className="mf-btn mf-btn--quiet" onClick={() => go("create", `copy:${event.id}`)}><Icon name="plus" />Host again</button>}
      {!cancelled && <button type="button" className="mf-btn mf-btn--quiet" onClick={() => go("event", event.id)}><Icon name="arrow" />View page</button>}
    </div>

    <div className="hm" ref={people} tabIndex={-1}>
      <div className="hm-main">
        {cancelled && <p className="ev-status" data-bad><strong>You cancelled this gathering.</strong></p>}
        {refunds.length > 0 && <section aria-labelledby="hm-refunds">
          <h2 id="hm-refunds">Refunds</h2>
          <p>Anything paid online goes back through Razorpay by itself. What you were paid in person, or Razorpay couldn&apos;t send, is yours to give back.</p>
          <ul className="hm-people">{refunds.map((r) => <li key={r.id}><Avatar name={nameOf(r)} id={r.user} src={r.guestAvatar} size="lg" /><div className="hm-who"><h3>{nameOf(r)}</h3><HostPayment request={r} /></div></li>)}</ul>
        </section>}

        {asking.length > 0 && <section aria-labelledby="hm-asking">
          <h2 id="hm-asking">{asking.length === 1 ? "1 person wants" : `${asking.length} people want`} to join</h2>
          <ul className="hm-asking">{asking.map((r) => <Asking key={r.id} request={r} item={event} fits={taken + (r.seats ?? 1) <= places} friend={all.find((f) => f.companionOf === r.id)}
            decide={decide} block={block} />)}</ul>
        </section>}

        {!cancelled && <section aria-labelledby="hm-going">
          <h2 id="hm-going">{over || arrived ? `${arrived} of ${going.length} came` : "Going"}</h2>
          <div className="hm-places"><SeatDots taken={taken} total={places} /><p>{taken >= places ? "Full" : `${taken} of ${places} places taken`}</p></div>
          {going.length > 12 && <div className="dr-find"><label className="mf-field" htmlFor="find-going">Find a guest</label><input id="find-going" type="search" className="mf-input" value={query} onChange={(e) => setQuery(e.target.value)} /></div>}
          {going.length > 0 && !shown.length && <p>Nobody called &ldquo;{query.trim()}&rdquo; has a place.</p>}
          {going.length > 0 ? <ul className="hm-people">{shown.map((r) => {
            const inviter = all.find((x) => x.id === r.companionOf);
            const friend = all.find((x) => x.companionOf === r.id && x.status === "approved");
            return <li key={r.id}>
              <Avatar name={nameOf(r)} id={r.user} src={r.guestAvatar} size="lg" />
              <div className="hm-who">
                <h3><a {...linkTo("person", r.user)}>{nameOf(r)}</a></h3>
                {r.companionOf && <p>{inviter ? `${first(inviter)}'s` : "A guest's"} +1</p>}
                {r.seats === 2 && !friend && <p>Bringing a +1 who hasn&apos;t accepted yet</p>}
                {r.checkedIn && <p><Icon name="check" size={18} />Arrived</p>}
                <HostPayment request={r} />
              </div>
              {open && !r.checkedIn && <ConfirmAction label="Remove" aria={`Remove ${nameOf(r)}`} question={`Remove ${first(r)}?`} yes={`Remove ${first(r)}`} no="Keep them"
                onConfirm={() => decide(r, "removed", `${first(r)} was removed.`)}>{removeMeans(r, all, event.joinMode)}</ConfirmAction>}
            </li>;
          })}</ul> : <p>{over ? "Nobody had a place." : asking.length ? "Nobody yet. Say yes to someone above." : "Nobody yet. Send the invite to a few friends or a group you're in."}</p>}
        </section>}

        {waitlisted.length > 0 && <section aria-labelledby="hm-waitlist">
          <h2 id="hm-waitlist">On the waitlist</h2>
          <p>{event.joinMode === "open" ? "If a place opens, the first who fits gets it." : "If a place opens, the first who fits comes to you for an answer."}</p>
          <ul className="hm-people">{waitlisted.map((r) => <li key={r.id}><Avatar name={nameOf(r)} id={r.user} src={r.guestAvatar} size="lg" /><div className="hm-who"><h3><a {...linkTo("person", r.user)}>{nameOf(r)}</a></h3>{r.seats === 2 && <p>With a +1</p>}</div></li>)}</ul>
        </section>}
      </div>

      {open && <aside className="hm-side">
        <section aria-labelledby="hm-invite">
          <h2 id="hm-invite">Fill the group</h2>
          <div className="ev-buttons"><CopyInviteButton eventId={event.id} title={event.title} primary={!isToday} /><ShareCard event={event} kind="hosting" /></div>
        </section>
        {arrived ? <p>Someone is already checked in, so this can&apos;t be cancelled here.</p>
          : <ConfirmAction label="Cancel gathering" question="Cancel this gathering?" yes="Yes, cancel it" no="Keep it"
            onConfirm={() => act(() => livePost(`/events/${event.id}/cancel-event`, {}), "Gathering cancelled.")}>{cancelMeans(all)}</ConfirmAction>}
      </aside>}
    </div>
  </article>;
}

type AskingProps = {
  request: Request; item: Event; fits: boolean; friend?: Request;
  decide: (request: Request, status: "approved" | "declined", message: string | ((r: { status?: string }) => string)) => Promise<boolean>;
  block: (request: Request) => Promise<boolean>;
};

/** Someone asking for a place, with what they wrote, and yes or no. */
function Asking({ request, item, fits, friend, decide, block }: AskingProps) {
  const { busy, linkTo } = useLive();
  const name = first(request);
  return <li>
    <div className="hm-asker">
      <Avatar name={nameOf(request)} id={request.user} src={request.guestAvatar} size="lg" />
      <div className="hm-who">
        <h3><a {...linkTo("person", request.user)}>{nameOf(request)}</a></h3>
        <p>{request.guestAttended ? `Been to ${request.guestAttended} ${request.guestAttended === 1 ? "gathering" : "gatherings"}` : "New to Mehfil"}{request.seats === 2 ? `, bringing ${friend ? nameOf(friend) : "a +1"}` : ""}</p>
      </div>
    </div>
    {request.note && <blockquote>{request.note}</blockquote>}
    {request.guestBio && <p className="hm-bio"><strong>About them</strong> {request.guestBio}</p>}
    {Boolean(item.questions?.length) && <dl>{item.questions!.map((question, i) => <div key={i}><dt>{question}</dt><dd>{request.answers?.[i] || "No answer"}</dd></div>)}</dl>}
    {!fits && <p className="mf-hint">{request.seats === 2 ? "There aren't two places left" : "There are no places left"}, so a yes puts {name} on the waitlist.</p>}
    <div className="hm-answer">
      <button type="button" className="mf-btn mf-btn--strong mf-btn--small" disabled={busy} aria-label={`Say yes to ${nameOf(request)}`}
        onClick={() => void decide(request, "approved", (r) => r.status === "waitlisted" ? `It's full, so ${name} is on the waitlist.` : `${name} is in.`)}><Icon name="check" />Say yes</button>
      <ConfirmAction label="Say no" aria={`Say no to ${nameOf(request)}`} question={`Say no to ${name}?`} yes="Say no" no="Go back"
        onConfirm={() => decide(request, "declined", `${name} won't be joining.`)}>{request.seats === 2 && friend ? `They and ${first(friend)} will` : "They'll"} see that their request wasn&apos;t accepted, and can&apos;t ask to join this one again.</ConfirmAction>
      <ConfirmAction label="Block" aria={`Block ${nameOf(request)}`} question={`Block ${name}?`} yes="Block" no="Go back"
        onConfirm={() => block(request)}>They won&apos;t be able to ask to join your gatherings, and you won&apos;t see their messages. They aren&apos;t told. You still need to answer this request, and places they already have stay.</ConfirmAction>
    </div>
  </li>;
}

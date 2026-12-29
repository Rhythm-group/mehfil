"use client";

import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/live/Art";
import ConfirmAction from "@/components/live/ConfirmAction";
import HostGathering from "@/components/live/HostGathering";
import HostStart from "@/components/live/HostStart";
import { useLive } from "@/components/live/LiveContext";
import { GatewaySettings } from "@/components/live/Payments";
import TodayCard from "@/components/live/TodayCard";
import Cover from "@/components/ui/Cover";
import { liveRequest } from "@/lib/api/live";
import { dateLabel, timeLabel } from "@/lib/formatters";
import { hostedGatherings, type Hosted } from "@/lib/hosting";
import { PAYMENT_RESULTS, readUnfinished } from "@/lib/hosting-setup";
import { profileIsComplete } from "@/lib/live-flow";

type Draft = { id: string; data: { title?: string; date?: string; city?: string }; updatedAt: string };

export default function HostView() {
  const { profile, userId, go, setNotice, showError, route } = useLive();
  // Back from Razorpay (?payments=…). Read once; the address is tidied below.
  const [payments] = useState(() => new URLSearchParams(window.location.search).get("payments"));

  useEffect(() => {
    if (!payments) return;
    window.history.replaceState(null, "", "/host");
    const { text, error } = PAYMENT_RESULTS[payments] || PAYMENT_RESULTS.failed;
    if (error) showError(text); else setNotice(text);
    // They were in the middle of a gathering when they went to connect: take them back to it.
    const unfinished = userId ? readUnfinished(window.sessionStorage, userId) : null;
    if (unfinished?.connecting) go("create", unfinished.route, "", true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!profileIsComplete(profile)) return <HostStart />;
  if (route.id) return <HostGathering id={route.id} />;
  return <HostDashboard fromPayments={Boolean(payments)} />;
}

/** The first visit: nothing hosted yet, so one thing to do. */
function HostWelcome() {
  const { profile, linkTo } = useLive();
  return <section className="mf hs">
    <div className="hs-photo"><img src="/images/landing/carrom.webp" alt="" /></div>
    <div className="hs-main">
      <header>
        <h1>You can host now, {profile!.name.split(" ")[0]}</h1>
        <p>Start small: something you already do, with room for a few more.</p>
      </header>
      <a className="mf-btn" {...linkTo("create")}>Host your first gathering</a>
      <section className="hs-pay">
        <h2>Charging for it?</h2>
        <GatewaySettings intro="Guests can always pay you at the venue. To take payments online, connect Razorpay now or whenever you need it." />
      </section>
    </div>
  </section>;
}

const PAST_SHOWN = 4;
const several = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Everything someone hosts: today, what's waiting for them, what's coming up, and what's behind them. */
function HostDashboard({ fromPayments }: { fromPayments: boolean }) {
  const { state, userId, today, nowTime, profile, linkTo } = useLive();
  const [paymentsOpen, setPaymentsOpen] = useState(fromPayments);
  const [needsGateway, setNeedsGateway] = useState(false);
  const [allPast, setAllPast] = useState(false);
  const [drafts, setDrafts] = useState<Draft[] | "loading" | "failed">("loading");
  const loadDrafts = useCallback(() => { setDrafts("loading"); liveRequest<Draft[]>("/host/drafts").then(setDrafts).catch(() => setDrafts("failed")); }, []);
  useEffect(loadDrafts, [loadDrafts]);

  const { current, past } = hostedGatherings(state, userId, today, nowTime);
  const nothingYet = !current.length && !past.length;
  if (nothingYet && drafts === "loading") return <p role="status" className="mf hd-loading">Opening Host studio</p>;
  if (nothingYet && !drafts.length) return <HostWelcome />;

  const waiting = [...current, ...past].filter((h) => h.asking || h.refunds);
  // One orange button on the page. On the day, it's the door.
  const hostingToday = current.some((h) => h.event.date === today);

  return <section className="mf mg hd">
    <header>
      <h1>Host studio</h1>
      <a className={`mf-btn${hostingToday ? " mf-btn--quiet" : ""}`} {...linkTo("create")}><Icon name="plus" />Host a gathering</a>
    </header>
    <TodayCard role="host" />

    {(waiting.length > 0 || needsGateway) && <section className="hd-waiting" aria-labelledby="hd-waiting">
      <h2 id="hd-waiting">Waiting for you</h2>
      <ul>
        {waiting.map(({ event, asking, refunds }) => <li key={event.id}><a {...linkTo("host", event.id)}>
          <span><strong>{[asking && `${several(asking, "person wants", "people want")} to join`, refunds && `${several(refunds, "refund", "refunds")} to send`].filter(Boolean).join(", ")}</strong>{event.title}</span><Icon name="back" />
        </a></li>)}
        {needsGateway && <li><a href="#online-payments" onClick={() => setPaymentsOpen(true)}><span><strong>Connect Razorpay</strong>Until you do, guests pay you at the venue</span><Icon name="back" /></a></li>}
      </ul>
    </section>}

    {current.length > 0 ? <HostedList title="Coming up" items={current} />
      : <div className="disc-empty"><img className="empty-photo" src="/images/landing/carrom.webp" alt="" /><h2>Nothing coming up</h2><p>{past.length ? "Hosting the same thing again? Everything but the date can be copied from a past one." : "Your drafts are below, or start something new."}</p></div>}

    {drafts === "failed" ? <section className="mg-group"><h2>Drafts</h2><div className="hd-failed"><p>Your drafts didn&apos;t load. They&apos;re still saved.</p><button type="button" className="mf-btn mf-btn--quiet mf-btn--small" onClick={loadDrafts}>Try again</button></div></section>
      : drafts !== "loading" && drafts.length > 0 && <section className="mg-group">
        <h2>Drafts</h2>
        <ul className="hd-drafts">{drafts.map((draft) => <DraftRow key={draft.id} draft={draft} onDeleted={() => setDrafts((list) => Array.isArray(list) ? list.filter((d) => d.id !== draft.id) : list)} />)}</ul>
      </section>}

    <HostedList title="Past" items={allPast ? past : past.slice(0, PAST_SHOWN)} over />
    {!allPast && past.length > PAST_SHOWN && <button type="button" className="mf-btn mf-btn--quiet mg-more" onClick={() => setAllPast(true)}>Show all {past.length}</button>}

    <footer>
      <details className="hs-online" id="online-payments" open={paymentsOpen} onToggle={(e) => setPaymentsOpen(e.currentTarget.open)}>
        <summary>Online payments</summary>
        <GatewaySettings onStatus={(connected, needed) => { setNeedsGateway(!connected && needed); if (!connected && needed) setPaymentsOpen(true); }}
          intro="Take payments online for priced gatherings: in full, or half to book and the rest at the venue. Refunds go back automatically." />
      </details>
      {profile?.followerCount !== undefined && <p>{profile.followerCount ? <><a {...linkTo("person", profile.id)}>{several(profile.followerCount, "person follows", "people follow")} you</a> and will hear when you publish.</> : "When people follow you, they hear about each gathering you publish."}</p>}
    </footer>
  </section>;
}

function HostedList({ title, items, over }: { title: string; items: Hosted[]; over?: boolean }) {
  if (!items.length) return null;
  return <section className="mg-group" data-quiet={over || undefined}>
    <h2>{title}</h2>
    <ul>{items.map((h) => <HostedRow key={h.event.id} hosted={h} over={over} />)}</ul>
  </section>;
}

function HostedRow({ hosted: { event, taken, places, waitlisted, came, confirmed }, over }: { hosted: Hosted; over?: boolean }) {
  const { today, go, linkTo } = useLive();
  const cancelled = event.status === "cancelled";
  const status = cancelled ? "You cancelled this" : over ? confirmed ? `${came} of ${confirmed} came` : "Nobody joined this one"
    : taken >= places ? `Full${waitlisted ? `, ${waitlisted} on the waitlist` : ""}` : `${taken} of ${places} places taken`;
  return <li className="mg-row">
    <Cover event={event} date={event.date} thumbnail />
    <div className="mg-text">
      <h3><a {...linkTo("host", event.id)}>{event.title}</a></h3>
      <p>{dateLabel(event.date)}, {timeLabel(event.time)} · {event.area}{event.city && event.city !== event.area ? `, ${event.city}` : ""}</p>
      <p className="mg-status">{status}</p>
    </div>
    {over && <div className="mg-actions">
      {/* Feedback opens the day after. */}
      {!cancelled && came > 0 && event.date < today && <button type="button" className="mf-btn mf-btn--quiet mf-btn--small" aria-label={`Feedback, ${event.title}`} onClick={() => go("reviews", event.id)}>Feedback</button>}
      <button type="button" className="mf-btn mf-btn--quiet mf-btn--small" aria-label={`Host again, ${event.title}`} onClick={() => go("create", `copy:${event.id}`)}>Host again</button>
    </div>}
  </li>;
}

function DraftRow({ draft, onDeleted }: { draft: Draft; onDeleted: () => void }) {
  const { linkTo, showError, setNotice } = useLive();
  const title = draft.data.title || "Untitled gathering";
  const edited = new Date(draft.updatedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
  const remove = () => liveRequest(`/host/drafts/${encodeURIComponent(draft.id)}`, { method: "DELETE" })
    .then(() => { onDeleted(); setNotice("Draft deleted."); return true; }, () => { showError("The draft is still there. Check your connection and try again."); return false; });
  return <li>
    <div><h3>{title}</h3><p>Last edited {edited}</p></div>
    <a className="mf-btn mf-btn--quiet mf-btn--small" aria-label={`Continue, ${title}`} {...linkTo("create", draft.id)}>Continue</a>
    <ConfirmAction label="Delete" aria={`Delete draft, ${title}`} question="Delete this draft?" yes="Delete it" no="Keep it" onConfirm={remove}>You can&apos;t get it back.</ConfirmAction>
  </li>;
}

"use client";

import Avatar from "@/components/live/Avatar";
import TodayCard from "@/components/live/TodayCard";
import { useEffect, useRef, useState } from "react";
import type { Event, Request } from "@/types/domain";
import { dateLabel, timeLabel } from "@/lib/formatters";
import LiveArt from "@/components/live/LiveArt";
import { EmptyIcon, useLive } from "@/components/live/LiveContext";
import { priceText } from "@/components/live/listing";
import CopyInviteButton from "@/components/live/CopyInviteButton";
import { livePost, liveRequest } from "@/lib/api/live";
import { eventHasStarted, profileIsComplete } from "@/lib/live-flow";
import { GatewaySettings, HostPayment } from "@/components/live/Payments";

type Verification = { verified: boolean; maskedId: string | null; verifiedName: string | null; available: boolean };
type Draft = { id: string; data: { title?: string; date?: string; city?: string }; updatedAt: string };

const RESULT_MESSAGES: Record<string, { text: string; error?: boolean }> = {
  verified: { text: "Identity verified. You can host gatherings now." },
  cancelled: { text: "Verification was cancelled. You can try again whenever you're ready.", error: true },
  expired: { text: "That verification link expired. Please start again.", error: true },
  mismatch: { text: "We couldn't match the verification to this browser. Start again from the same device and browser.", error: true },
  duplicate: { text: "This Aadhaar is already linked to another Mehfil account. Each person can have one host account.", error: true },
  retired: { text: "This Aadhaar was used by a Mehfil account that was deleted recently, so it can't verify a new host account yet. If you think this is a mistake, contact us through Report a concern.", error: true },
  not_linked: { text: "Your DigiLocker account isn't linked to an Aadhaar number. Link Aadhaar in DigiLocker, then try again.", error: true },
  failed: { text: "Verification didn't complete. Please try again in a few minutes.", error: true },
};

const PAYMENT_MESSAGES: Record<string, { text: string; error?: boolean }> = {
  connected: { text: "Razorpay connected. You can now take payments online for priced gatherings." },
  cancelled: { text: "Connecting Razorpay was cancelled. You can try again whenever you're ready.", error: true },
  expired: { text: "That Razorpay link expired. Please start again.", error: true },
  mismatch: { text: "We couldn't match the Razorpay connection to this browser. Start again from the same device and browser.", error: true },
  in_use: { text: "That Razorpay account is already connected to another Mehfil host.", error: true },
  failed: { text: "Razorpay didn't connect. Please try again in a few minutes.", error: true },
};

export default function HostView() {
  const { profile, goThroughProfile, setNotice, showError, reload } = useLive();
  const [verification, setVerification] = useState<Verification | null>(null);

  // Show the result of a DigiLocker round trip (?verification=…), then tidy the URL.
  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get("verification");
    if (!result) return;
    const message = RESULT_MESSAGES[result] || RESULT_MESSAGES.failed;
    if (message.error) showError(message.text); else setNotice(message.text);
    window.history.replaceState(null, "", "/host");
    if (result === "verified") reload().catch(showError);
  }, []);

  // And of connecting Razorpay (?payments=…).
  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get("payments");
    if (!result) return;
    const message = PAYMENT_MESSAGES[result] || PAYMENT_MESSAGES.failed;
    if (message.error) showError(message.text); else setNotice(message.text);
    window.history.replaceState(null, "", "/host");
  }, []);

  useEffect(() => {
    if (!profile) return;
    liveRequest<Verification>("/host/verification").then(setVerification)
      .catch(() => setVerification({ verified: false, maskedId: null, verifiedName: null, available: false }));
  }, [profile?.id, profile?.hostVerified]);

  if (!profile) {
    return <section className="live-panel"><h1>Host on Mehfil</h1><p>Sign in to verify your identity and start hosting small gatherings.</p><button className="primary" onClick={() => goThroughProfile("host", "")}>Sign in to host</button></section>;
  }
  if (!profileIsComplete(profile)) {
    return <section className="live-panel"><h1>Host on Mehfil</h1><div className="live-next-step"><p>Add your name, email and date of birth first. Then you'll verify your identity and can start hosting.</p><button className="primary" onClick={() => goThroughProfile("host", "")}>Complete profile</button></div></section>;
  }
  if (!profile.hostVerified) return <VerifyIdentity available={verification?.available ?? null} />;
  return <HostDashboard verification={verification} />;
}

function VerifyIdentity({ available }: { available: boolean | null }) {
  const { busy, setBusy, showError } = useLive();
  const [consent, setConsent] = useState(false);

  const start = async () => {
    setBusy(true);
    try {
      const { url } = await livePost<{ url: string }>("/host/verification", {});
      window.location.assign(url); // Leaves Mehfil for DigiLocker; the callback brings the person back to /host.
    } catch (error) { showError(error); setBusy(false); }
  };

  return <section className="live-panel live-verify">
    <h1>Verify your identity to host</h1>
    <p>Hosts verify their Aadhaar through DigiLocker, the government's document wallet. It takes about a minute, and you can host straight after.</p>
    <ol className="live-verify-steps">
      <li><strong>Sign in to DigiLocker</strong><span>You'll leave Mehfil briefly and sign in with your Aadhaar-linked mobile number.</span></li>
      <li><strong>Approve sharing</strong><span>DigiLocker asks you to allow Mehfil to read your Aadhaar details.</span></li>
      <li><strong>Start hosting</strong><span>You come back here verified and can publish your first gathering.</span></li>
    </ol>
    <div className="live-privacy-note">
      <strong>What Mehfil keeps</strong>
      <p>Your name as it appears on Aadhaar and the last four digits of your Aadhaar number. Mehfil never stores your full Aadhaar number or the document. One Aadhaar can be linked to one host account.</p>
    </div>
    {available === null ? <p className="live-hint" role="status">Checking whether verification is available…</p>
      : available === false ? <div className="live-next-step"><strong>Identity verification isn't available yet.</strong><p>We're finishing the DigiLocker connection. Please check back soon.</p></div> : <>
      <label className="live-choice"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /><span>I agree to share my Aadhaar details from DigiLocker with Mehfil to verify my identity as a host.</span></label>
      <button className="primary" disabled={!consent || busy} aria-busy={busy || undefined} onClick={() => void start()}>Verify with DigiLocker</button>
    </>}
  </section>;
}

function HostDashboard({ verification }: { verification: Verification | null }) {
  const { state, userId, today, nowTime, go, route, profile, linkTo } = useLive();
  const focusId = route.id;
  const focusPayments = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("payments");
  const isPastEvent = (e: Event) => e.status === "cancelled" || e.date < today || (e.date === today && e.end <= nowTime);
  const focused = state.events.find((e) => e.id === focusId && e.host === userId);
  const [tab, setTab] = useState<"current" | "history">(focused && isPastEvent(focused) ? "history" : "current");
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => { liveRequest<Draft[]>("/host/drafts").then(setDrafts).catch(() => setDrafts([])); }, []);

  const mine = state.events.filter((e) => e.host === userId);
  const isPast = isPastEvent;

  // Arriving from "Manage guest list": bring that gathering into view and move focus to it.
  useEffect(() => {
    if (!focusId) return;
    const frame = window.requestAnimationFrame(() => {
      const card = document.getElementById(`host-event-${focusId}`);
      card?.scrollIntoView({ block: "start", behavior: "smooth" });
      card?.querySelector<HTMLElement>("h3")?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [focusId, tab]);
  const current = mine.filter((e) => !isPast(e)).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  const history = mine.filter(isPast).sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`));

  // Tabs: arrow keys move between them (WAI-ARIA tabs pattern).
  const tabs = [{ key: "current", label: "Current", count: current.length + drafts.length }, { key: "history", label: "History", count: history.length }] as const;
  const onTabKey = (e: React.KeyboardEvent) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const next = e.key === "Home" ? "current" : e.key === "End" ? "history" : tab === "current" ? "history" : "current";
    setTab(next);
    tabRefs.current[next]?.focus();
  };

  return <section className="live-host">
    <header className="live-host-header">
      <div>
        <h1>Host studio</h1>
        {profile && profile.followerCount !== undefined && <p className="live-follower-count"><a {...linkTo("person", profile.id)}>{profile.followerCount} {profile.followerCount === 1 ? "follower" : "followers"}</a> · Followers hear when you publish a gathering.</p>}
        {verification?.maskedId && <p className="live-verified-badge"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6Z" /><path d="M9 12l2 2 4-4" /></svg>Verified · Aadhaar {verification.maskedId}</p>}
      </div>
      <button className="primary" onClick={() => go("create", "")}>+ Host a new gathering</button>
    </header>
    <TodayCard role="host" />
    <details className="live-host-payments" open={focusPayments || undefined}>
      <summary>Online payments (Razorpay)</summary>
      <GatewaySettings intro="Take payments online for priced gatherings: in full, or half to book and the rest at the venue. Guests pay through Razorpay into your own account, and refunds go back automatically." />
    </details>

    <div className="live-tabs" role="tablist" aria-label="Your gatherings">
      {tabs.map((t) => <button key={t.key} ref={(el) => { tabRefs.current[t.key] = el; }} role="tab" id={`host-tab-${t.key}`} aria-selected={tab === t.key} aria-controls={`host-panel-${t.key}`} tabIndex={tab === t.key ? 0 : -1} onClick={() => setTab(t.key)} onKeyDown={onTabKey}>
        {t.label} <span className="live-tab-count">{t.count}</span>
      </button>)}
    </div>

    <div role="tabpanel" id={`host-panel-${tab}`} aria-labelledby={`host-tab-${tab}`} tabIndex={0} className="live-tabpanel">
      {tab === "current" ? <>
        {drafts.length > 0 && <div className="live-host-section">
          <h2>Drafts</h2>
          {drafts.map((draft) => <DraftRow key={draft.id} draft={draft} onDeleted={() => setDrafts((list) => list.filter((d) => d.id !== draft.id))} />)}
        </div>}
        {current.length > 0 && <div className="live-host-section">
          {drafts.length > 0 && <h2>Upcoming</h2>}
          {current.map((item) => <CurrentEvent key={item.id} item={item} focused={item.id === focusId} />)}
        </div>}
        {!current.length && !drafts.length && <div className="live-empty"><EmptyIcon /><h2>No upcoming gatherings</h2><p>Publish a gathering and it appears here with its requests and guest list.</p><button className="primary" onClick={() => go("create", "")}>Host a new gathering</button></div>}
      </> : <>
        {history.map((item) => <PastEvent key={item.id} item={item} focused={item.id === focusId} />)}
        {!history.length && <div className="live-empty"><EmptyIcon /><h2>No past gatherings yet</h2><p>Gatherings you've hosted move here once they end, with attendance and feedback.</p></div>}
      </>}
    </div>
  </section>;
}

function DraftRow({ draft, onDeleted }: { draft: Draft; onDeleted: () => void }) {
  const { go, showError, setNotice } = useLive();
  const edited = new Date(draft.updatedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  return <article className="live-host-card live-host-card--draft">
    <div className="live-host-card-body">
      <span className="live-chip">Draft</span>
      <h3>{draft.data.title || "Untitled gathering"}</h3>
      <p className="live-host-meta">Last edited {edited}{draft.data.city ? ` · ${draft.data.city}` : ""}</p>
    </div>
    <div className="live-host-actions">
      <button className="secondary" onClick={() => go("create", draft.id)}>Continue editing</button>
      <button className="secondary live-danger" onClick={() => {
        if (!window.confirm(`Delete the draft “${draft.data.title || "Untitled gathering"}”?`)) return;
        liveRequest(`/host/drafts/${encodeURIComponent(draft.id)}`, { method: "DELETE" }).then(() => { onDeleted(); setNotice("Draft deleted."); }).catch(showError);
      }}>Delete</button>
    </div>
  </article>;
}

function RequestRow({ request, item, started }: { request: Request; item: Event; started: boolean }) {
  const { busy, run, linkTo, state } = useLive();
  const name = request.guestName || "Guest";
  // Parties: a guest bringing a friend, and the friend's own request (decided with the guest's).
  const inviter = request.companionOf ? state.requests.find((r) => r.id === request.companionOf) : undefined;
  const friend = request.seats === 2 ? state.requests.find((r) => r.companionOf === request.id && ["pending", "approved", "waitlisted"].includes(r.status)) : undefined;
  const decide = (status: "approved" | "declined" | "removed", message: string | ((r: { status: string }) => string)) =>
    run(() => livePost<{ status: string }>(`/requests/${request.id}/status`, { status }), message);
  const block = () => {
    if (!window.confirm(`Block ${name}? They won't be able to ask to join your gatherings, and you won't see their messages. Blocking doesn't remove them from gatherings they're already confirmed for.`)) return;
    void run(() => livePost(`/people/${encodeURIComponent(request.user)}/block`, {}), `${name} is blocked. They aren't told.`);
  };
  return <div className="live-row">
    <Avatar name={name} id={request.user} src={request.guestAvatar} size="lg" />
    <div className="live-request">
      <strong><a {...linkTo("person", request.user)}>{name}</a>{request.checkedIn ? " · Checked in" : ""}</strong>
      {request.seats === 2 && <span className="live-chip">{friend ? `+1: ${friend.guestName || "friend"}` : "+1 friend · invite not accepted yet"}</span>}
      {request.companionOf && <span className="live-chip">{inviter?.guestName ? `${inviter.guestName.split(" ")[0]}'s +1` : "Friend of a guest"}</span>}
      <span className="live-request-meta">{request.guestAttended ? `Attended ${request.guestAttended} ${request.guestAttended === 1 ? "gathering" : "gatherings"}` : "New to Mehfil gatherings"}</span>
      {request.status === "approved" && <HostPayment request={request} />}
      {request.status === "pending" && request.guestBio && <p className="live-request-bio">{request.guestBio}</p>}
      {request.status === "pending" && <p>{request.note}</p>}
      {request.status === "pending" && item.questions?.map((question, i) => <p key={i} className="live-answer"><span>{question}</span>{request.answers?.[i] || "—"}</p>)}
    </div>
    {!started && request.status === "pending" && !request.companionOf && <div>
      <button className="secondary" disabled={busy} onClick={() => decide("approved", (r) => r.status === "waitlisted" ? "The gathering is full; this guest joined the waitlist." : "Guest approved.")}>Approve</button>
      <button className="secondary" disabled={busy} onClick={() => decide("declined", "Request declined.")}>Decline</button>
      <button className="live-link-button" disabled={busy} onClick={block}>Block</button>
    </div>}
    {!started && request.status === "approved" && !request.checkedIn && <button className="secondary live-danger" disabled={busy} onClick={() => {
      if (window.confirm(`Remove ${request.guestName || "this guest"} from the gathering?`)) decide("removed", "Guest removed. The next eligible guest was promoted.");
    }}>Remove</button>}
  </div>;
}

function CurrentEvent({ item, focused }: { item: Event; focused: boolean }) {
  const { state, today, nowTime, busy, run, go } = useLive();
  const started = eventHasStarted(item.date, item.time, today, nowTime);
  const requests = state.requests.filter((r) => r.eventId === item.id);
  const pending = requests.filter((r) => r.status === "pending");
  const confirmed = requests.filter((r) => r.status === "approved");
  const waitlisted = requests.filter((r) => r.status === "waitlisted");
  const toConfirm = requests.filter((r) => r.payment?.status === "refund_failed" || (r.payment?.status === "refund_due" && r.payment.method === "cash")).length;
  return <article className="live-host-card" id={`host-event-${item.id}`} data-focused={focused || undefined}>
    <div className="live-host-card-art"><LiveArt event={item} thumbnail /></div>
    <div className="live-host-card-body">
      <h3 tabIndex={-1}>{item.title}</h3>
      <p className="live-host-meta">{dateLabel(item.date)} · {timeLabel(item.time)}–{timeLabel(item.end)} IST · {item.area}, {item.city}</p>
      <p className="live-host-stats">
        <span className="live-chip">{confirmed.reduce((sum, r) => sum + (r.seats ?? 1), 0)} of {item.capacity - 1} places taken</span>
        {pending.length > 0 && <span className="live-chip live-chip--attention">{pending.length} awaiting review</span>}
        {waitlisted.length > 0 && <span className="live-chip">{waitlisted.length} waitlisted</span>}
        <span className="live-chip">{priceText(item.priceInr, item.paymentMode)}</span>
        {toConfirm > 0 && <span className="live-chip live-chip--attention">{toConfirm} {toConfirm === 1 ? "refund" : "refunds"} to send</span>}
      </p>
      <div className="live-host-actions">
        <button className="secondary" onClick={() => go("event", item.id)}>View listing</button>
        {!started && <button className="secondary" onClick={() => go("create", `edit:${item.id}`)}>Edit</button>}
        {item.date === today && <button className="secondary" onClick={() => go("checkin", item.id)}>Door check-in</button>}
        <button className="secondary" onClick={() => go("room", item.id)}>Room</button>
        {!started && <button className="secondary live-danger" disabled={busy} onClick={() => {
          if (window.confirm("Cancel this gathering and all reservations?")) run(() => livePost(`/events/${item.id}/cancel-event`, {}), "Gathering cancelled.");
        }}>Cancel gathering</button>}
      </div>
      <RefundsOwed item={item} />
      <details className="live-host-requests" open={pending.length > 0 || focused}>
        <summary>Requests and guests ({pending.length + confirmed.length})</summary>
        {pending.length > 0 && <><h4>Awaiting your review</h4>{pending.map((r) => <RequestRow key={r.id} request={r} item={item} started={started} />)}</>}
        {confirmed.length > 0 && <><h4>Confirmed</h4>{confirmed.map((r) => <RequestRow key={r.id} request={r} item={item} started={started} />)}</>}
        {waitlisted.length > 0 && <><h4>Waitlist</h4>{waitlisted.map((r) => <RequestRow key={r.id} request={r} item={item} started={started} />)}</>}
        {!pending.length && !confirmed.length && !waitlisted.length && <div className="live-host-empty-guests">
          <p>No requests yet. Share your invite link to get your first guests.</p>
          <CopyInviteButton eventId={item.id} title={item.title} />
        </div>}
      </details>
    </div>
  </article>;
}

function PastEvent({ item, focused }: { item: Event; focused: boolean }) {
  const { state, go } = useLive();
  const requests = state.requests.filter((r) => r.eventId === item.id);
  const attended = requests.filter((r) => r.checkedIn).length;
  const confirmed = requests.filter((r) => r.status === "approved").length;
  const cancelled = item.status === "cancelled";
  return <article className="live-host-card live-host-card--past" id={`host-event-${item.id}`} data-focused={focused || undefined}>
    <div className="live-host-card-art"><LiveArt event={item} thumbnail /></div>
    <div className="live-host-card-body">
      <span className={`live-chip${cancelled ? " live-chip--muted" : ""}`}>{cancelled ? "Cancelled" : "Completed"}</span>
      <h3 tabIndex={-1}>{item.title}</h3>
      <p className="live-host-meta">{dateLabel(item.date)} · {item.area}, {item.city}</p>
      {!cancelled && <p className="live-host-stats"><span className="live-chip">{attended} attended</span><span className="live-chip">{confirmed} confirmed</span></p>}
      <RefundsOwed item={item} />
      <div className="live-host-actions">
        <button className="secondary" onClick={() => go("event", item.id)}>View listing</button>
        {!cancelled && <button className="secondary" onClick={() => go("reviews", item.id)}>Feedback</button>}
        <button className="secondary" onClick={() => go("create", `copy:${item.id}`)}>Host again</button>
      </div>
    </div>
  </article>;
}

/** Guests who paid and then lost their place in a way that earns a refund, until it's sent. Online
 *  refunds go back through Razorpay by themselves; cash ones (and failed online ones) are the host's to send. */
function RefundsOwed({ item }: { item: Event }) {
  const { state } = useLive();
  const owed = state.requests.filter((r) => r.eventId === item.id && r.status !== "approved" && ["refund_due", "refund_pending", "refund_failed"].includes(r.payment?.status || ""));
  if (!owed.length) return null;
  return <div className="live-refunds" role="region" aria-label={`Refunds for ${item.title}`}>
    <h4>Refunds</h4>
    <p className="live-hint">These guests paid and then left more than a day before, were removed, paid after their place had gone, or the gathering was cancelled. Online payments are refunded automatically through Razorpay; anything paid at the venue, or a refund Razorpay couldn&apos;t make, is yours to send back.</p>
    {owed.map((r) => <div className="live-row" key={r.id}>
      <Avatar name={r.guestName || "Guest"} id={r.user} src={r.guestAvatar} />
      <div className="live-request"><strong>{r.guestName || "Guest"}</strong><HostPayment request={r} /></div>
    </div>)}
  </div>;
}

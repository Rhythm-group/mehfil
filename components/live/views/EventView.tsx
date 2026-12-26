"use client";

import { FriendClaim, FriendInvite, readFriendInvite } from "@/components/live/PlusOne";
import CantMakeIt from "@/components/live/CantMakeIt";
import ShareCard from "@/components/live/ShareCard";
import AddToCalendar from "@/components/live/AddToCalendar";
import HostCard from "@/components/live/HostInfo";
import VenueMap from "@/components/live/VenueMap";
import { useEffect, useState } from "react";
import { dateLabel, timeLabel } from "@/lib/formatters";
import LiveArt from "@/components/live/LiveArt";
import { EmptyIcon, useLive } from "@/components/live/LiveContext";
import { livePost, liveRequest } from "@/lib/api/live";
import { eventHasStarted, profileIsComplete, requestStatusText } from "@/lib/live-flow";
import { priceText } from "@/components/live/listing";
import CopyInviteButton from "@/components/live/CopyInviteButton";
import { GuestPayment } from "@/components/live/Payments";

type Quota = { totalCapacity: number; totalTaken: number; availableSpots: number };

export default function EventView() {
  const { event, eventLoading, mine, isHost, profile, busy, run, go, linkTo, goThroughProfile, inviteJoin, today, nowTime, state, section, route } = useLive();
  const [quota, setQuota] = useState<Quota | null>(null);
  // A +1 invite code from the link, kept through signing in.
  const [friendToken, setFriendToken] = useState(() => typeof window === "undefined" ? "" : readFriendInvite(route.id));

  useEffect(() => {
    if (!event) { setQuota(null); return; }
    liveRequest<Quota>(`/events/${encodeURIComponent(event.id)}/quota`).then(setQuota).catch(() => setQuota(null));
  }, [event?.id, state.requests.length]);

  // An invite link (?join=1) scrolls to and focuses the join action.
  useEffect(() => {
    if (!inviteJoin || !event) return;
    const frame = window.requestAnimationFrame(() => {
      const target = document.querySelector<HTMLTextAreaElement>("#join-form textarea")
        || document.querySelector<HTMLElement>(".live-invite-action");
      target?.scrollIntoView({ block: "center", behavior: "smooth" });
      target?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [inviteJoin, event?.id, profile?.id]);

  if (!event) {
    return eventLoading ? <p>Loading gathering…</p>
      : <div className="live-empty"><EmptyIcon /><h1>Gathering not found.</h1><p>It may have been removed, or the link may be incomplete. Ask the person who shared it, or find another gathering.</p><button className="secondary" onClick={() => go("discover", "")}>Browse gatherings</button></div>;
  }

  const started = eventHasStarted(event.date, event.time, today, nowTime);
  const activeMine = mine && ["pending", "approved", "waitlisted"].includes(mine.status) ? mine : undefined;
  // Host tools appear when the host came from Host studio; from Discover they see the guest view.
  const hostTools = isHost && section === "host";
  const minAge = Math.max(event.conditions?.minAge || 0, event.adultsOnly ? 18 : 0);
  const eligibility = [minAge ? `${minAge} and over` : "", event.conditions?.studentsOnly ? "Students" : "", event.conditions?.womenOnly ? "Women" : ""].filter(Boolean);
  const declaration = [event.conditions?.studentsOnly && "a student", event.conditions?.womenOnly && "a woman"].filter(Boolean).join(" and ");

  return <section className="live-panel">
    {/* Opened from Host studio, hosts get their tools; from Discover, they see what guests see. */}
    {section === "host" ? <a className="back" {...linkTo("host", event.id)}>← Host studio</a> : <a className="back" {...linkTo("discover")}>← All gatherings</a>}
    <div className="live-event-hero"><LiveArt event={event} /></div>
    <p className="eyebrow">{event.category} · {event.area}, {event.city}</p>
    <h1>{event.title}</h1>
    <p>{dateLabel(event.date)} · {timeLabel(event.time)}–{timeLabel(event.end)} IST{event.status === "cancelled" ? " · Cancelled" : ""}</p>
    {event.hostInfo && <HostCard host={event.hostInfo} hostId={event.host} profile={linkTo("person", event.host)} />}
    <p>{event.description}</p>
    <p><strong>House rules:</strong> {event.rules}</p>
    {event.meetingPoint && <p><strong>Meeting point:</strong> {event.meetingPoint}</p>}
    <p><strong>Address:</strong> {event.address}</p>
    {event.venuePoint && <VenueMap point={event.venuePoint} title={event.title} />}
    <p><strong>Price:</strong> {priceText(event.priceInr, event.paymentMode)}{event.priceInr && event.includes ? `. Includes ${event.includes}.` : ""}</p>
    {eligibility.length > 0 && <p><strong>Who it's for:</strong> {eligibility.join(" · ")}</p>}
    <p><strong>Joining:</strong> {event.joinMode === "open" ? "Open — places are confirmed straight away." : "The host reviews each request."}</p>
    {quota && <p className="live-spots"><strong>{quota.totalTaken} going</strong> · {quota.availableSpots > 0 ? `${quota.availableSpots} of ${quota.totalCapacity} places left` : "Full — new requests join the waitlist"}</p>}
    {hostTools && event.status !== "cancelled" && quota?.totalTaken === 0 && <div className="live-next-step"><strong>Your meetup is live.</strong><p>Share the link with friends or in your community groups to get your first guests.</p></div>}
    <CopyInviteButton eventId={event.id} title={event.title} primary={hostTools} />
    {inviteJoin && <p className="live-next-step">You were invited to this meetup. Sign in or request a place below to join.</p>}
    {mine && !isHost && <div id="payment"><GuestPayment event={event} request={mine} /></div>}

    {friendToken && !activeMine && !isHost && event.status !== "cancelled" && !started && <FriendClaim event={event} token={friendToken} onDone={() => setFriendToken("")} />}
    {event.status === "cancelled" ? <p>This gathering was cancelled by the host.</p>
      : hostTools ? <><button className="secondary" onClick={() => go("host", event.id)}>Manage guest list</button>{!started && <ShareCard event={event} kind="hosting" />}</>
      : isHost ? <p className="live-hosting-note">You&apos;re hosting this gathering. <a {...linkTo("host", event.id)}>Manage it in Host studio →</a></p>
      : mine && mine.status !== "cancelled" ? <>
        {mine.companionOf && <p className="live-plus-one-done"><strong>You&apos;re {mine.partnerName ? `${mine.partnerName}'s` : "a friend's"} +1.</strong> Your place goes with theirs.</p>}
        <p className="live-next-step"><strong>Your status:</strong> {started && ["pending", "waitlisted"].includes(mine.status) ? "Place was not confirmed" : requestStatusText(mine)}.</p>
        {["pending", "waitlisted"].includes(mine.status) && started ? <p>This gathering has started and your place was not confirmed.</p>
          : mine.status === "pending" ? <p>The host will review your introduction. Check My gatherings for an update.</p>
          : mine.status === "waitlisted" ? <p>If a place opens, your status will update automatically.</p> : null}
        {["declined", "removed"].includes(mine.status) && <p>This request is closed. You can discover another gathering.</p>}
        {mine.status === "approved" && <><button className="primary" onClick={() => go("room", event.id)}>Open room</button><button className="secondary" onClick={() => go("pass", event.id)}>Entry pass</button>{!started && <AddToCalendar event={event} />}</>}
        {mine.status === "approved" && !mine.checkedIn && <><ShareCard event={event} kind="going" firstName={profile?.name && profile.name !== "New member" ? profile.name.split(" ")[0] : undefined} /><CantMakeIt event={event} /></>}
        {["pending", "waitlisted"].includes(mine.status) && !started && <button className="secondary live-danger" disabled={busy} onClick={() => run(() => livePost(`/events/${event.id}/cancel`, {}), "Request cancelled.")}>Cancel request</button>}
        {!started && !mine.companionOf && <FriendInvite event={event} mine={mine} />}
      </>
      : started ? <p>This gathering has started. New requests are closed.</p>
      : profile && !profileIsComplete(profile) ? <div className="live-next-step"><p>Complete your profile before requesting a place.</p><button className="primary live-invite-action" onClick={() => goThroughProfile("event", event.id)}>Complete profile</button></div>
      : profile ? <form id="join-form" onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const note = String(data.get("note"));
        const answers = (event.questions || []).map((_, i) => String(data.get(`answer${i}`) || ""));
        run(() => livePost<{ status: string }>(`/events/${event.id}/rsvp`, { note, answers, confirmEligibility: data.get("eligible") === "on", bringFriend: data.get("bringFriend") === "on" }),
          (result) => (result.status === "approved" ? "Your place is confirmed." : result.status === "waitlisted" ? "You are on the waitlist." : "Your request is waiting for the host.") + (data.get("bringFriend") === "on" ? " Now send your +1 their invite link." : ""));
      }}>
        <label>Introduction to the host <textarea name="note" maxLength={1000} required defaultValue="I would love to join." /></label>
        {event.questions?.map((question, i) => <label key={i}>{question} <textarea name={`answer${i}`} maxLength={500} required rows={2} /></label>)}
        {declaration && <label className="live-choice"><input type="checkbox" name="eligible" required /><span>I confirm I'm {declaration}, as this gathering is for {eligibility.filter((x) => x === "Students" || x === "Women").join(" and ").toLowerCase()} only.</span></label>}
        {event.conditions?.friendsWelcome && <label className="live-choice live-choice--described"><input type="checkbox" name="bringFriend" />
          <span><strong>Bring a friend (+1)</strong><span className="live-hint">You&apos;ll get a link to send them; they accept with their own Mehfil account. If only one place is left, you both join the waitlist.</span></span></label>}
        {event.priceInr ? <p className="live-hint">{event.paymentMode === "online" || event.paymentMode === "deposit"
          ? `This gathering costs ₹${event.priceInr.toLocaleString("en-IN")} a place. Once your place is confirmed, you pay ${event.paymentMode === "deposit" ? "half now and the rest at the venue" : "online"} through Razorpay within 24 hours, or the place goes to the next person. Leave more than a day before and your payment comes back automatically.`
          : `This gathering costs ₹${event.priceInr.toLocaleString("en-IN")} a place, paid to the host at the venue.`}</p> : null}
        <button className="primary" disabled={busy}>{event.joinMode === "approval" ? "Request a place" : "Reserve a place"}</button>
      </form>
      : <button className="primary live-invite-action" onClick={() => goThroughProfile("event", event.id)}>Sign in to join</button>}

    {profile && <details className="live-report"><summary>Report a safety concern</summary>
      <p>Your report is stored privately for the team to review. For immediate danger, contact local emergency services.</p>
      <form onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const reason = String(new FormData(form).get("reason"));
        run(() => livePost(`/events/${event.id}/reports`, { reason }), "Report submitted.").then((saved) => { if (saved) form.reset(); });
      }}><label>What happened? <textarea name="reason" maxLength={2000} required /></label><button className="secondary" disabled={busy}>Submit report</button></form>
    </details>}
  </section>;
}

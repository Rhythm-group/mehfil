"use client";

import { useEffect, useState } from "react";
import { dateLabel, timeLabel } from "@/lib/formatters";
import LiveArt from "@/components/live/LiveArt";
import { EmptyIcon, useLive } from "@/components/live/LiveContext";
import { livePost, liveRequest } from "@/lib/api/live";
import { eventHasStarted, profileIsComplete, requestStatusText } from "@/lib/live-flow";

type Quota = { totalCapacity: number; totalTaken: number; availableSpots: number };

export default function EventView() {
  const { event, eventLoading, mine, isHost, profile, busy, run, go, linkTo, goThroughProfile, setNotice, inviteJoin, today, nowTime, state } = useLive();
  const [quota, setQuota] = useState<Quota | null>(null);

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
  const copyInvite = () => {
    const shareUrl = `${window.location.origin}/r/${encodeURIComponent(event.id)}?join=1`;
    if (!navigator.clipboard?.writeText) { setNotice(`Share this link: ${shareUrl}`); return; }
    navigator.clipboard.writeText(shareUrl)
      .then(() => setNotice("Gathering link copied."))
      .catch(() => setNotice("Could not copy the link. You can share this page from your browser."));
  };

  return <section className="live-panel">
    <a className="back" {...linkTo("discover")}>← All gatherings</a>
    <div className="live-event-hero"><LiveArt event={event} /></div>
    <p className="eyebrow">{event.category} · {event.area}, {event.city}</p>
    <h1>{event.title}</h1>
    <p>{dateLabel(event.date)} · {timeLabel(event.time)}–{timeLabel(event.end)} IST{event.status === "cancelled" ? " · Cancelled" : ""}</p>
    <p>{event.description}</p>
    <p><strong>House rules:</strong> {event.rules}</p>
    <p><strong>Address:</strong> {event.address}</p>
    <p><strong>Joining:</strong> {event.joinMode === "open" ? "Open — places are confirmed straight away." : "The host reviews each request."}</p>
    {quota && <p className="live-spots"><strong>{quota.totalTaken} going</strong> · {quota.availableSpots > 0 ? `${quota.availableSpots} of ${quota.totalCapacity} places left` : "Full — new requests join the waitlist"}</p>}
    {isHost && event.status !== "cancelled" && quota?.totalTaken === 0 && <div className="live-next-step"><strong>Your meetup is live.</strong><p>Share the link with friends or in your community groups to get your first guests.</p></div>}
    <button className={isHost ? "primary" : "secondary"} onClick={copyInvite}>Copy invite link</button>
    {inviteJoin && <p className="live-next-step">You were invited to this meetup. Sign in or request a place below to join.</p>}

    {event.status === "cancelled" ? <p>This gathering was cancelled by the host.</p>
      : isHost ? <button className="secondary" onClick={() => go("host", "")}>Manage guest list</button>
      : mine && mine.status !== "cancelled" ? <>
        <p className="live-next-step"><strong>Your status:</strong> {started && ["pending", "waitlisted"].includes(mine.status) ? "Place was not confirmed" : requestStatusText(mine)}.</p>
        {["pending", "waitlisted"].includes(mine.status) && started ? <p>This gathering has started and your place was not confirmed.</p>
          : mine.status === "pending" ? <p>The host will review your introduction. Check My gatherings for an update.</p>
          : mine.status === "waitlisted" ? <p>If a place opens, your status will update automatically.</p> : null}
        {["declined", "removed"].includes(mine.status) && <p>This request is closed. You can discover another gathering.</p>}
        {mine.status === "approved" && <><button className="primary" onClick={() => go("room", event.id)}>Open room</button><button className="secondary" onClick={() => go("pass", event.id)}>Entry pass</button></>}
        {["approved", "pending", "waitlisted"].includes(mine.status) && !mine.checkedIn && !started && <button className="secondary live-danger" disabled={busy} onClick={() => run(() => livePost(`/events/${event.id}/cancel`, {}), "Request cancelled.")}>Cancel request</button>}
      </>
      : started ? <p>This gathering has started. New requests are closed.</p>
      : profile && !profileIsComplete(profile) ? <div className="live-next-step"><p>Complete your profile before requesting a place.</p><button className="primary live-invite-action" onClick={() => goThroughProfile("event", event.id)}>Complete profile</button></div>
      : profile ? <form id="join-form" onSubmit={(e) => {
        e.preventDefault();
        const note = String(new FormData(e.currentTarget).get("note"));
        run(() => livePost<{ status: string }>(`/events/${event.id}/rsvp`, { note }),
          (result) => result.status === "approved" ? "Your place is confirmed." : result.status === "waitlisted" ? "You are on the waitlist." : "Your request is waiting for the host.");
      }}>
        <label>Introduction to the host <textarea name="note" maxLength={1000} required defaultValue="I would love to join." /></label>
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

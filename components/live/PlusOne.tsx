"use client";

import { useEffect, useState } from "react";
import type { Event, Request } from "@/types/domain";
import { livePost, livePublic } from "@/lib/api/live";
import { profileIsComplete } from "@/lib/live-flow";
import { useLive } from "./LiveContext";

const STORE = (eventId: string) => `mehfil-friend-invite:${eventId}`;
const VALID = /^[0-9a-f]{40}$/;

/**
 * The +1 invite code from the link (/r/<gathering>?friend=<code>). It is kept for this tab so it
 * survives signing in on the way to accepting.
 */
export function readFriendInvite(eventId: string) {
  try {
    const fromLink = new URLSearchParams(window.location.search).get("friend") || "";
    if (VALID.test(fromLink)) { window.sessionStorage.setItem(STORE(eventId), fromLink); return fromLink; }
    const kept = window.sessionStorage.getItem(STORE(eventId)) || "";
    return VALID.test(kept) ? kept : "";
  } catch { return ""; }
}

function forgetFriendInvite(eventId: string) {
  try { window.sessionStorage.removeItem(STORE(eventId)); } catch { /* Nothing kept. */ }
}

/** For the friend who opened a +1 link: who invited them, and accepting with their own account. */
export function FriendClaim({ event, token, onDone }: { event: Event; token: string; onDone: () => void }) {
  const { profile, goThroughProfile, run } = useLive();
  const [invite, setInvite] = useState<{ inviterName: string; status: string } | "invalid" | null>(null);
  const [eligible, setEligible] = useState(false);

  useEffect(() => {
    livePublic<{ inviterName: string; status: string }>(`/friend-invites/${token}`)
      .then(setInvite).catch(() => { setInvite("invalid"); forgetFriendInvite(event.id); });
  }, [token, event.id]);

  if (!invite) return <p className="live-hint" role="status">Checking your invite…</p>;
  if (invite === "invalid") {
    return <div className="live-next-step"><p><strong>This +1 invite can&apos;t be used.</strong> It may already have been accepted, or your friend changed their plans. You can still ask for a place yourself.</p></div>;
  }
  const name = invite.inviterName;
  const groups = [event.conditions?.studentsOnly && "Students", event.conditions?.womenOnly && "Women"].filter(Boolean) as string[];
  const declaration = [event.conditions?.studentsOnly && "a student", event.conditions?.womenOnly && "a woman"].filter(Boolean).join(" and ");
  const needsConfirmation = Boolean(declaration);
  return <section className="live-plus-one live-plus-one--claim" aria-labelledby="friend-claim-title">
    <h2 id="friend-claim-title">{name} invited you as their +1</h2>
    <p>Your place goes with {name}&apos;s: {invite.status === "approved" ? `${name} is confirmed, so you're in as soon as you accept.` : invite.status === "pending" ? `the host is reviewing ${name}'s request, and you'll both hear together.` : `you're both on the waitlist and move up together.`}</p>
    <p className="live-hint">You&apos;ll get your own entry pass, so you need to be signed in with your own phone number.</p>
    {!profile ? <button type="button" className="primary" onClick={() => goThroughProfile("event", event.id)}>Sign in to accept</button>
      : !profileIsComplete(profile) ? <button type="button" className="primary" onClick={() => goThroughProfile("event", event.id)}>Complete your profile to accept</button>
      : <>
        {needsConfirmation && <label className="live-choice"><input type="checkbox" checked={eligible} onChange={(e) => setEligible(e.target.checked)} /><span>I confirm I&apos;m {declaration}, as this gathering is for {groups.join(" and ").toLowerCase()} only.</span></label>}
        <button type="button" className="primary" disabled={needsConfirmation && !eligible}
          onClick={() => run(() => livePost(`/friend-invites/${token}/claim`, needsConfirmation ? { confirmEligibility: true } : {}), `You're ${name}'s +1.`).then((done) => { if (done) { forgetFriendInvite(event.id); onDone(); } })}>Accept invite</button>
      </>}
  </section>;
}

/** For the guest bringing a friend: the link to send, or who is coming with them. */
export function FriendInvite({ event, mine }: { event: Event; mine: Request }) {
  const { run, busy } = useLive();
  const [copied, setCopied] = useState("");
  if ((mine.seats ?? 1) !== 2 || !["pending", "approved", "waitlisted"].includes(mine.status)) return null;
  if (!mine.friendToken) {
    return <p className="live-plus-one-done"><strong>Your +1:</strong> {mine.partnerName ? `${mine.partnerName} is coming with you.` : "your friend has accepted."}</p>;
  }
  const url = `${window.location.origin}/r/${encodeURIComponent(event.id)}?friend=${mine.friendToken}`;
  const share = async () => {
    try {
      if (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) {
        await navigator.share({ title: event.title, text: `Come with me to ${event.title} on Mehfil. Accept my +1 here:`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied("Invite link copied. Send it to your friend.");
    } catch (error) {
      if ((error as Error)?.name !== "AbortError") setCopied(`Copy this link and send it to your friend: ${url}`);
    }
  };
  return <section className="live-plus-one" aria-labelledby="plus-one-title">
    <h2 id="plus-one-title">Your +1</h2>
    <p>Send your friend this link. They&apos;ll sign in with their own phone number to accept, and get their own entry pass. Their place goes with yours.</p>
    <div className="live-confirm-actions">
      <button type="button" className="primary" onClick={() => void share()}>Send invite link</button>
      <button type="button" className="secondary live-danger" disabled={busy}
        onClick={() => { if (window.confirm("Remove your +1? Your friend's place will be freed for someone on the waitlist.")) void run(() => livePost(`/events/${event.id}/friend/remove`, {}), "Your +1 was removed. You're still going."); }}>
        Remove my +1
      </button>
    </div>
    <p className="live-hint" role="status">{copied}</p>
  </section>;
}

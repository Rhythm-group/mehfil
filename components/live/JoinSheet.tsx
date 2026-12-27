"use client";

import { useEffect, useRef, useState } from "react";
import type { Event } from "@/types/domain";
import { livePost } from "@/lib/api/live";
import { Icon } from "./Art";
import { useLive } from "./LiveContext";

type Props = { event: Event; full: boolean; onClose: () => void };

/** What the button that opens this sheet says: only a gathering that confirms straight away can be "Count me in". */
export const joinLabel = (event: Event, full: boolean) => full ? "Join the waitlist" : event.joinMode === "open" ? "Count me in" : "Ask to join";

/** Asking for a place: slides up from the bottom on phones, sits in the middle on larger screens. */
export default function JoinSheet({ event, full, onClose }: Props) {
  const { busy, setBusy, reload, setNotice } = useLive();
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  useEffect(() => { dialog.current?.showModal(); }, []);

  const host = event.hostInfo?.name.split(" ")[0] || "the host";
  const online = Boolean(event.priceInr) && (event.paymentMode === "online" || event.paymentMode === "deposit");
  const groups = [event.conditions?.studentsOnly && ["a student", "students"], event.conditions?.womenOnly && ["a woman", "women"]].filter(Boolean) as string[][];

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const bringFriend = data.get("bringFriend") === "on";
    setBusy(true);
    setError("");
    try {
      const result = await livePost<{ status: string }>(`/events/${event.id}/rsvp`, {
        note: String(data.get("note")),
        answers: (event.questions || []).map((_, i) => String(data.get(`answer${i}`) || "")),
        confirmEligibility: data.get("eligible") === "on",
        bringFriend,
      });
      const refreshed = await reload().then(() => true, () => false);
      // A confirmed place gets its own moment (YoureIn), so it needs no message here.
      const message = result.status === "waitlisted" ? "You're on the waitlist. If a place opens, this page updates by itself."
        : result.status !== "approved" ? `Your request is with ${host}. You'll see the answer here and in My gatherings.`
        : online ? "Your place is held. Pay online to confirm it."
        : refreshed ? "" : "Your place is confirmed.";
      setNotice([message, message && bringFriend && "You can send your +1 their invite link now.", !refreshed && "The latest information could not be loaded. Reload the page to see it."].filter(Boolean).join(" "));
      onClose();
      window.scrollTo(0, 0);
    } catch (problem) {
      setError((problem as Error)?.message || "That didn't go through. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return <dialog ref={dialog} className="mf ev-sheet" aria-labelledby="join-title" onClose={onClose}>
    <form onSubmit={submit}>
      <div className="ev-sheet-head">
        <h2 id="join-title">{joinLabel(event, full)}</h2>
        <button type="button" className="ev-round" aria-label="Close" onClick={() => dialog.current?.close()}><Icon name="close" /></button>
      </div>
      <label>Say hi to {host}
        <textarea name="note" maxLength={1000} required rows={3} defaultValue="I would love to join." /></label>
      {event.questions?.map((question, i) => <label key={i}>{question}<textarea name={`answer${i}`} maxLength={500} required rows={2} /></label>)}
      {groups.length > 0 && <label className="ev-check"><input type="checkbox" name="eligible" required />
        <span>I confirm I&apos;m {groups.map(([one]) => one).join(" and ")}, as this gathering is for {groups.map(([, many]) => many).join(" and ")} only.</span></label>}
      {event.conditions?.friendsWelcome && <label className="ev-check"><input type="checkbox" name="bringFriend" />
        <span><strong>Bring a friend (+1)</strong><br />You&apos;ll get a link to send them; they accept with their own Mehfil account. If only one place is left, you both join the waitlist.</span></label>}
      {event.priceInr ? <p className="ev-sheet-terms">{online
        ? `This gathering costs ₹${event.priceInr.toLocaleString("en-IN")} a place. Once your place is confirmed, you pay ${event.paymentMode === "deposit" ? "half now and the rest at the venue" : "online"} through Razorpay within 24 hours, or the place goes to the next person. Leave more than a day before and your payment comes back automatically.`
        : `This gathering costs ₹${event.priceInr.toLocaleString("en-IN")} a place, paid to the host at the venue.`}</p> : null}
      {error && <p className="ev-sheet-error" role="alert">{error}</p>}
      <button className="mf-btn" disabled={busy} aria-busy={busy || undefined}>{full ? "Join the waitlist" : event.joinMode === "open" ? "Confirm my place" : "Send request"}</button>
    </form>
  </dialog>;
}

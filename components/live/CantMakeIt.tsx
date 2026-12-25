"use client";

import { useEffect, useRef, useState } from "react";
import type { Event } from "@/types/domain";
import { livePost } from "@/lib/api/live";
import { eventHasStarted } from "@/lib/live-flow";
import { useLive } from "./LiveContext";

/**
 * For a confirmed guest: give the place up in two taps. The next person on the waitlist moves up
 * and the host is told. Once the gathering has started the place can't be passed on, so it
 * points to the room instead.
 */
export default function CantMakeIt({ event }: { event: Event }) {
  const { busy, run, go, today, nowTime } = useLive();
  const [confirming, setConfirming] = useState(false);
  const confirmButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (confirming) confirmButton.current?.focus(); }, [confirming]);

  if (eventHasStarted(event.date, event.time, today, nowTime)) {
    return <p className="live-hint">Can&apos;t make it after all? <button type="button" className="live-link-button" onClick={() => go("room", event.id)}>Let the host know in the room</button>.</p>;
  }
  if (!confirming) {
    return <button type="button" className="secondary live-danger" onClick={() => setConfirming(true)}>I can&apos;t make it</button>;
  }
  return <div className="live-confirm" role="group" aria-labelledby={`cant-${event.id}`}>
    <p id={`cant-${event.id}`}><strong>Give up your place?</strong> It goes to the next person on the waitlist and the host is told. You can ask again later if there&apos;s room.</p>
    <div className="live-confirm-actions">
      <button ref={confirmButton} type="button" className="primary live-danger-fill" disabled={busy}
        onClick={() => run(() => livePost(`/events/${event.id}/cancel`, {}), "Your place has been given up. Thanks for letting the host know.").then((done) => { if (done) setConfirming(false); })}>
        Yes, give up my place
      </button>
      <button type="button" className="secondary" onClick={() => setConfirming(false)}>Keep my place</button>
    </div>
  </div>;
}

"use client";

import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { dateLabel, timeLabel } from "@/lib/formatters";
import { useLive } from "@/components/live/LiveContext";
import { livePost } from "@/lib/api/live";
import { isNetworkError, passHash, queueCheckIn, queuedCheckIns } from "@/lib/offline";
import type { Request } from "@/types/domain";

/** Whether a guest's place still needs paying (or the host hasn't confirmed it yet). */
const unpaid = (r: Request) => r.payment?.status === "due" || r.payment?.status === "sent";
const unpaidText = (r: Request) => `₹${(r.payment?.amount || 0).toLocaleString("en-IN")} ${r.payment?.status === "sent" ? "sent, not confirmed by you" : "due"}`;

/**
 * Door check-in for the host: scan a pass, type its code, or pick a guest by name. Without signal,
 * passes are matched on this phone and check-ins are queued until it is back online.
 */
export default function CheckinView() {
  const { event, isHost, busy, setBusy, go, showError, setNotice, today, state, reload } = useLive();
  const [camera, setCamera] = useState(false);
  const [query, setQuery] = useState("");
  const [queued, setQueued] = useState(queuedCheckIns);
  const videoRef = useRef<HTMLVideoElement>(null);
  const eventId = event?.id;

  const guests = state.requests
    .filter((r) => r.eventId === eventId && r.status === "approved")
    .sort((a, b) => (a.guestName || "").localeCompare(b.guestName || ""));
  const waiting = queued.filter((q) => q.eventId === eventId);
  const arrived = new Set([...guests.filter((g) => g.checkedIn).map((g) => g.id), ...waiting.map((q) => q.requestId)]);
  const nameOf = (id?: string) => guests.find((g) => g.id === id || g.user === id)?.guestName || "Guest";

  // Back online, the app sends queued check-ins; refresh what this screen shows.
  useEffect(() => {
    const refresh = () => setQueued(queuedCheckIns());
    window.addEventListener("online", refresh);
    const timer = window.setInterval(refresh, 5000);
    return () => { window.removeEventListener("online", refresh); window.clearInterval(timer); };
  }, []);

  const checkIn = async (target: { pass?: string; requestId?: string }) => {
    if (!eventId) return;
    setBusy(true);
    setNotice("");
    // Payment is between guest and host, so an unpaid guest isn't blocked, but the host decides knowingly.
    const listed = target.requestId ? guests.find((g) => g.id === target.requestId) : undefined;
    if (listed && unpaid(listed) && !window.confirm(`${listed.guestName || "This guest"} hasn't paid yet (${unpaidText(listed)}). Check them in anyway? If they pay you in cash, mark it in Host studio.`)) {
      setBusy(false);
      return;
    }
    try {
      try {
        const result = await livePost<{ guestId: string }>("/organizer/check-in",
          target.requestId ? { eventId, requestId: target.requestId } : { eventId, qrToken: target.pass });
        const scanned = listed || guests.find((g) => g.user === result.guestId && !g.companionOf);
        setNotice(`${nameOf(target.requestId || result.guestId)} checked in.${scanned && unpaid(scanned) ? ` Their payment isn't confirmed yet (${unpaidText(scanned)}).` : ""}`);
        await reload().catch(() => undefined);
      } catch (error) {
        if (!isNetworkError(error)) throw error;
        // No signal: check the pass against the guest list saved on this phone.
        let guest = target.requestId ? guests.find((g) => g.id === target.requestId) : undefined;
        if (!guest && target.pass) {
          if (!guests.some((g) => g.passHashes?.length)) {
            throw new Error("Without signal, passes can be checked only if this phone opened Mehfil with signal today or yesterday. Check the guest in by name below.");
          }
          const hash = await passHash(target.pass);
          guest = guests.find((g) => g.passHashes?.includes(hash));
        }
        if (!guest) throw new Error("This pass isn't on the guest list for this gathering.");
        if (arrived.has(guest.id)) throw new Error(`${guest.guestName || "This guest"} is already checked in.`);
        queueCheckIn({ eventId, requestId: guest.id, at: new Date().toISOString() });
        setQueued(queuedCheckIns());
        setNotice(`${guest.guestName || "Guest"} checked in. Saved on this phone; it syncs when you're back online.${unpaid(guest) ? ` Their payment isn't confirmed yet (${unpaidText(guest)}).` : ""}`);
      }
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  };

  // Scan frames from the rear camera until a QR code is read, then check that pass in.
  useEffect(() => {
    if (!camera || !eventId || !isHost) return;
    let stopped = false;
    let frame = 0;
    let stream: MediaStream | null = null;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (stopped) { stream.getTracks().forEach((track) => track.stop()); return; }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d", { willReadFrequently: true });
        const tick = () => {
          if (stopped) return;
          if (video.readyState === 4 && context) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            context.drawImage(video, 0, 0);
            const image = context.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(image.data, image.width, image.height);
            if (code) { setCamera(false); void checkIn({ pass: code.data }); return; }
          }
          frame = requestAnimationFrame(tick);
        };
        tick();
      } catch {
        setCamera(false);
        showError("Camera unavailable. Enter the guest's code, or check them in by name.");
      }
    })();
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((track) => track.stop());
    };
    // checkIn reads the latest guest list each time it runs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, eventId, isHost]);

  if (!event || !isHost) return <section className="live-panel"><button className="back" onClick={() => go("host")}>← Host studio</button><p>Only the host can check guests in.</p></section>;

  const shown = guests.filter((g) => !query || (g.guestName || "").toLowerCase().includes(query.trim().toLowerCase()));
  const share = guests.length ? Math.round((arrived.size / guests.length) * 100) : 0;
  return <section className="live-panel live-checkin">
    <button className="back" onClick={() => go("host", event.id)}>← Host studio</button>
    <h1>Door check-in</h1>
    <p className="live-checkin-event">{event.title} · {dateLabel(event.date)}, {timeLabel(event.time)} IST</p>
    {guests.length > 0 && <div className="live-arrivals">
      <p><strong>{arrived.size} of {guests.length}</strong> {guests.length === 1 ? "guest" : "guests"} arrived</p>
      <div className="live-arrivals-bar" aria-hidden="true"><span style={{ width: `${share}%` }} /></div>
    </div>}
    {event.date !== today ? <p className="live-next-step">Check-in opens on {dateLabel(event.date)}, two hours before the start. Open this page with signal that day and it works even if the venue has none.</p> : <>
      {waiting.length > 0 && <p className="live-checkin-queued" role="status">{waiting.length} {waiting.length === 1 ? "check-in is" : "check-ins are"} saved on this phone and will sync when you&apos;re back online.</p>}
      <div className="live-checkin-scan">
        {!camera ? <button className="primary" onClick={() => setCamera(true)}>Scan a pass</button>
          : <><video ref={videoRef} playsInline muted className="live-video" aria-label="QR camera preview" /><button className="secondary" onClick={() => setCamera(false)}>Stop camera</button></>}
        <form className="live-checkin-code" onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; void checkIn({ pass: String(new FormData(form).get("pass")) }).then(() => form.reset()); }}>
          <label>Or type the entry code <input name="pass" required autoComplete="off" autoCapitalize="characters" placeholder="MF-…" /></label>
          <button className="secondary" disabled={busy}>Check in</button>
        </form>
      </div>
    </>}
    <h2>Guests</h2>
    {guests.length > 6 && <label className="live-checkin-search">Find a guest <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Type a name" /></label>}
    {!guests.length ? <p className="live-hint">No confirmed guests yet.</p>
      : <ul className="live-guest-list">
        {shown.map((guest) => <li key={guest.id} data-arrived={arrived.has(guest.id) || undefined}>
          <span className="live-guest-name">{guest.guestName || "Guest"}{guest.companionOf && <span className="live-chip">+1 of {guests.find((g) => g.id === guest.companionOf)?.guestName?.split(" ")[0] || "a guest"}</span>}
            {/* At the door the host can see who still owes, and settle it in Host studio. */}
            {guest.payment?.status === "due" && <span className="live-chip live-chip--attention">Not paid yet</span>}
            {guest.payment?.status === "sent" && <span className="live-chip live-chip--attention">Payment to confirm</span>}
            {guest.payment?.status === "pay-at-venue" && <span className="live-chip">Pays ₹{guest.payment.amount.toLocaleString("en-IN")} here</span>}</span>
          {arrived.has(guest.id)
            ? <span className="live-guest-status"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>{waiting.some((q) => q.requestId === guest.id) ? "Arrived · not synced yet" : "Arrived"}</span>
            : event.date === today
              ? <button type="button" className="secondary" disabled={busy} onClick={() => void checkIn({ requestId: guest.id })} aria-label={`Check in ${guest.guestName || "guest"}`}>Check in</button>
              : <span className="live-guest-status live-guest-status--waiting">Not yet</span>}
        </li>)}
        {!shown.length && <li className="live-hint">No guest matches “{query}”.</li>}
      </ul>}
  </section>;
}

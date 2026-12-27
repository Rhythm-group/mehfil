"use client";

import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { Icon, SeatDots } from "@/components/live/Art";
import ConfirmAction from "@/components/live/ConfirmAction";
import { useLive } from "@/components/live/LiveContext";
import { HostPayment } from "@/components/live/Payments";
import { livePost } from "@/lib/api/live";
import { dateLabel, rupees, timeLabel } from "@/lib/formatters";
import { doorState, entryCode, hostProblem } from "@/lib/hosting";
import { isNetworkError, passHash, queueCheckIn, queuedCheckIns } from "@/lib/offline";
import type { Request } from "@/types/domain";

type Result = { tone: "good" | "bad"; title: string; text?: string; guestId?: string };
/** A reason of this screen's own, already in words for the host. */
class DoorProblem extends Error {}

const unpaid = (r: Request) => r.payment?.status === "due";
const nameOf = (r?: Request) => r?.guestName || "Guest";
const first = (r?: Request) => nameOf(r).split(" ")[0];

/**
 * Door check-in for the host: scan a pass, type its code, or pick a guest by name. Without signal,
 * passes are matched on this phone and check-ins are queued until it is back online.
 */
export default function CheckinView() {
  const { event, isHost, busy, setBusy, linkTo, setNotice, today, nowTime, state, reload } = useLive();
  const [camera, setCamera] = useState(false);
  const [query, setQuery] = useState("");
  const [code, setCode] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [queued, setQueued] = useState(queuedCheckIns);
  const videoRef = useRef<HTMLVideoElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const eventId = event?.id;

  // Always by name, arrived or not, so nobody moves while the host is looking for them.
  const guests = state.requests
    .filter((r) => r.eventId === eventId && r.status === "approved")
    .sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  const waiting = queued.filter((q) => q.eventId === eventId);
  const arrived = new Set([...guests.filter((g) => g.checkedIn).map((g) => g.id), ...waiting.map((q) => q.requestId)]);

  // Back online, the app sends queued check-ins; refresh what this screen shows.
  useEffect(() => {
    const refresh = () => setQueued(queuedCheckIns());
    window.addEventListener("online", refresh);
    const timer = window.setInterval(refresh, 5000);
    return () => { window.removeEventListener("online", refresh); window.clearInterval(timer); };
  }, []);

  // The button or camera that led here is gone, so the answer takes the focus.
  useEffect(() => { if (result) resultRef.current?.focus({ preventScroll: true }); }, [result]);

  /** Resolves to whether they're in. */
  const checkIn = async (target: { pass?: string; requestId?: string }) => {
    if (!eventId) return false;
    setBusy(true);
    setNotice("");
    setResult(null);
    try {
      try {
        const done = await livePost<{ guestId: string }>("/organizer/check-in",
          target.requestId ? { eventId, requestId: target.requestId } : { eventId, qrToken: target.pass });
        const guest = guests.find((g) => target.requestId ? g.id === target.requestId : g.user === done.guestId);
        await reload().catch(() => undefined);
        setResult({ tone: "good", title: `${nameOf(guest)} is checked in`, guestId: guest?.id });
      } catch (error) {
        if (!isNetworkError(error)) throw error;
        // No signal: check the pass against the guest list saved on this phone.
        let guest = target.requestId ? guests.find((g) => g.id === target.requestId) : undefined;
        if (!guest && target.pass) {
          if (!guests.some((g) => g.passHashes?.length)) {
            throw new DoorProblem("There's no signal, and this phone hasn't saved today's passes. Check them in by name instead.");
          }
          const hash = await passHash(target.pass);
          guest = guests.find((g) => g.passHashes?.includes(hash));
        }
        if (!guest) throw new DoorProblem("This pass isn't on the guest list for this gathering.");
        if (arrived.has(guest.id)) throw new DoorProblem(`${nameOf(guest)} is already checked in.`);
        queueCheckIn({ eventId, requestId: guest.id, at: new Date().toISOString() });
        setQueued(queuedCheckIns());
        setResult({ tone: "good", title: `${nameOf(guest)} is checked in`, text: "Saved on this phone. It syncs when you're back online.", guestId: guest.id });
      }
      return true;
    } catch (error) {
      setResult({ tone: "bad", title: "Not checked in", text: error instanceof DoorProblem ? error.message : hostProblem((error as Error)?.message || "") });
      return false;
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
        setResult({ tone: "bad", title: "The camera didn't open.", text: "Allow it in your browser's settings, or use their code or name." });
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

  if (!event || !isHost) return <section className="mf dr"><a className="ev-round hm-back" {...linkTo("host")}><Icon name="back" />Host studio</a><div className="disc-empty"><h1>Door check-in</h1><p>Only the host can check guests in.</p></div></section>;

  const door = doorState(event, today, nowTime);
  const open = door.state === "open";
  const shown = guests.filter((g) => nameOf(g).toLowerCase().includes(query.trim().toLowerCase()));
  const resultGuest = guests.find((g) => g.id === result?.guestId);

  return <section className="mf dr" data-open={open || undefined}>
    <div className="dr-head">
      <a className="ev-round hm-back" {...linkTo("host", event.id)}><Icon name="back" />Guest list</a>
      <h1>{!guests.length ? "Door check-in" : door.state === "before" ? `${guests.length} coming` : `${arrived.size} of ${guests.length} here`}</h1>
      <SeatDots taken={arrived.size} total={guests.length} />
      <p>{event.title}, {dateLabel(event.date)}, {timeLabel(event.time)}</p>
    </div>

    {result && <div ref={resultRef} className="dr-result" data-tone={result.tone} tabIndex={-1} role={result.tone === "bad" ? "alert" : "status"}>
      <Icon name={result.tone === "good" ? "check" : "close"} size={28} />
      <div><strong>{result.title}</strong>{result.text && <p>{result.text}</p>}{resultGuest && <HostPayment request={resultGuest} />}</div>
      <button type="button" className="ev-round" aria-label="Dismiss" onClick={() => setResult(null)}><Icon name="close" /></button>
    </div>}

    <div className="dr-scan">
      {open ? <>
        {camera && <video ref={videoRef} playsInline muted className="dr-video" aria-label="Camera, looking for a pass" />}
        <div className="dr-bar"><button type="button" className={`mf-btn${camera ? " mf-btn--quiet" : ""}`} disabled={busy && !camera} onClick={() => { setResult(null); setCamera(!camera); if (!camera) window.scrollTo({ top: 0 }); }}>
          {camera ? "Stop camera" : <><Icon name="scan" />{result ? "Scan next pass" : "Scan a pass"}</>}
        </button></div>
        <form onSubmit={(e) => { e.preventDefault(); if (entryCode(code)) void checkIn({ pass: entryCode(code) }).then((done) => { if (done) setCode(""); }); }}>
          <label className="mf-field" htmlFor="entry-code">Or type their entry code</label>
          <div><input id="entry-code" className="mf-input" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="MF-" />
            <button className="mf-btn mf-btn--quiet" disabled={busy}>Check in</button></div>
        </form>
      </> : <p className="ev-status">{door.state === "before"
        ? <span><strong>Check-in opens {event.date === today ? "" : `on ${dateLabel(event.date)} `}at {timeLabel(door.opens)}.</strong> Open this page that day while you have signal, and it works even if the venue has none.</span>
        : <strong>Check-in has closed.</strong>}</p>}
    </div>

    <div className="dr-guests">
      <h2>Guests</h2>
      {waiting.length > 0 && <p className="ev-status" role="status">{waiting.length} {waiting.length === 1 ? "check-in is" : "check-ins are"} saved on this phone and will sync when you&apos;re back online.</p>}
      {guests.length > 6 && <div className="dr-find"><label className="mf-field" htmlFor="find-guest">Find a guest</label><input id="find-guest" type="search" className="mf-input" value={query} onChange={(e) => setQuery(e.target.value)} /></div>}
      {!guests.length ? <p>Nobody has a place yet.</p> : <ul className="hm-people">
        {shown.map((guest) => {
          const here = arrived.has(guest.id);
          const label = `Check in ${nameOf(guest)}`;
          return <li key={guest.id} data-arrived={here || undefined}>
            <div className="hm-who">
              <h3>{nameOf(guest)}</h3>
              {guest.companionOf && <p>{first(guests.find((g) => g.id === guest.companionOf))}&apos;s +1</p>}
              {here && <p><Icon name="check" size={18} />{waiting.some((q) => q.requestId === guest.id) ? "Arrived, not synced yet" : "Arrived"}</p>}
              <HostPayment request={guest} />
            </div>
            {!here && open && (unpaid(guest)
              ? <ConfirmAction calm label="Check in" aria={label} question={`${first(guest)} hasn't paid the ${rupees(guest.payment!.online ?? guest.payment!.amount)} due online.`} yes="Check in anyway" no="Not yet"
                onConfirm={() => checkIn({ requestId: guest.id })}>If they pay you in person, mark it here too.</ConfirmAction>
              : <button type="button" className="mf-btn mf-btn--strong mf-btn--small" disabled={busy} aria-label={label} onClick={() => void checkIn({ requestId: guest.id })}>Check in</button>)}
          </li>;
        })}
        {!shown.length && <li>Nobody called &ldquo;{query.trim()}&rdquo; is on the list.</li>}
      </ul>}
    </div>
  </section>;
}

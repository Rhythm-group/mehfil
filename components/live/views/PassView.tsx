"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { dateLabel, timeLabel } from "@/lib/formatters";
import { useLive } from "@/components/live/LiveContext";
import AddToCalendar from "@/components/live/AddToCalendar";
import CantMakeIt from "@/components/live/CantMakeIt";
import ShareCard, { downloadFile } from "@/components/live/ShareCard";
import VenueMap from "@/components/live/VenueMap";
import { PaymentNudge } from "@/components/live/Payments";

/** The guest's ticket. It is saved on the phone, so it opens without signal at the venue. */
export default function PassView() {
  const { event, mine, profile, go, linkTo, showError, today } = useLive();
  const [qr, setQr] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setQr("");
    if (mine?.status !== "approved" || !mine.token) return;
    QRCode.toDataURL(mine.token, { width: 480, margin: 1, errorCorrectionLevel: "M" }).then(setQr)
      .catch(() => showError("Could not draw the QR code. Use the entry code."));
  }, [mine?.token, mine?.status, showError]);

  if (!event || mine?.status !== "approved") {
    return <section className="live-panel">
      <a className="back" {...linkTo("plans")}>← My gatherings</a>
      <div className="live-empty"><h1>No active pass</h1><p>A pass appears here once the host confirms your place.</p><a className="secondary" {...linkTo("plans")}>See my gatherings</a></div>
    </section>;
  }

  const code = mine.ticketCode || mine.token;
  const name = profile?.name && profile.name !== "New member" ? profile.name : "Guest";
  const revealed = !event.address.startsWith("Exact address is shared");
  const savePass = async () => {
    setSaving(true);
    try {
      const { renderPassImage } = await import("@/lib/share-image");
      downloadFile(await renderPassImage(event, { token: mine.token, code, name }));
    } catch { showError("The pass couldn't be saved as an image. You can still show this screen at the door."); }
    finally { setSaving(false); }
  };

  return <section className="live-panel live-pass-page">
    <a className="back" {...linkTo("plans")}>← My gatherings</a>
    <PaymentNudge request={mine} hostName={event.hostInfo?.name} onOpen={() => go("event", event.id)} />
    <article className="live-pass" aria-labelledby="pass-title">
      <header className="live-pass-head">
        <span className="live-pass-kicker">Entry pass</span>
        <span className="live-pass-name">{name}</span>
      </header>
      <div className="live-pass-details">
        <h1 id="pass-title">{event.title}</h1>
        <p className="live-pass-when">{dateLabel(event.date)} · {timeLabel(event.time)}–{timeLabel(event.end)} IST</p>
        <p className="live-pass-where">{revealed ? event.address : `${event.area}${event.city ? `, ${event.city}` : ""}`}</p>
      </div>
      <div className="live-pass-stub">
        {mine.checkedIn
          ? <p className="live-pass-status" data-done><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>Checked in. Enjoy the gathering!</p>
          : <>
            {qr ? <img className="live-pass-qr" src={qr} width={240} height={240} alt="Entry QR code. Show this to the host at the door." /> : <div className="live-pass-qr" aria-hidden="true" />}
            <p className="live-pass-code"><span>Entry code</span><code>{code}</code></p>
            <p className="live-pass-status">Show this at the door. Turn your screen brightness up if the scan is slow.</p>
          </>}
      </div>
    </article>
    <p className="live-hint live-pass-warning">This pass is your ticket: don&apos;t post it. To tell friends you&apos;re going, share the card instead, which has no entry code.</p>
    {revealed && event.venuePoint && <VenueMap point={event.venuePoint} title={event.title} />}
    <div className="live-pass-actions">
      <button type="button" className="secondary" onClick={() => void savePass()} disabled={saving} aria-busy={saving || undefined}>{saving ? "Saving…" : "Save pass to phone"}</button>
      <ShareCard event={event} kind="going" firstName={name !== "Guest" ? name.split(" ")[0] : undefined} />
      <button type="button" className="secondary" onClick={() => go("room", event.id)}>Open room</button>
    </div>
    {event.date >= today && <AddToCalendar event={event} />}
    {!mine.checkedIn && <CantMakeIt event={event} />}
  </section>;
}

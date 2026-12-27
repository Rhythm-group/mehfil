"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { dateLabel, timeLabel } from "@/lib/formatters";
import { useLive } from "@/components/live/LiveContext";
import AddToCalendar from "@/components/live/AddToCalendar";
import CantMakeIt from "@/components/live/CantMakeIt";
import ShareCard, { downloadFile } from "@/components/live/ShareCard";
import VenueMap from "@/components/live/VenueMap";
import { Icon } from "@/components/live/Art";
import Cover from "@/components/ui/Cover";
import { PaymentNudge } from "@/components/live/Payments";

/** The guest's ticket. It is saved on the phone, so it opens without signal at the venue. */
export default function PassView() {
  const { event, mine, profile, go, linkTo, showError, reload, today, nowTime } = useLive();
  const [qr, setQr] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setQr("");
    if (mine?.status !== "approved" || !mine.token) return;
    QRCode.toDataURL(mine.token, { width: 480, margin: 1, errorCorrectionLevel: "M" }).then(setQr)
      .catch(() => showError("Could not draw the QR code. Use the entry code."));
  }, [mine?.token, mine?.status, showError]);

  // At the door the host's phone checks the guest in, so this one asks now and then and the stub tears by itself.
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  const atDoor = !!event && mine?.status === "approved" && !mine.checkedIn && event.date === today
    && minutes(nowTime) >= minutes(event.time) - 120 && minutes(nowTime) <= minutes(event.end);
  useEffect(() => {
    if (!atDoor) return;
    const timer = window.setInterval(() => { if (!document.hidden && navigator.onLine) void reload().catch(() => undefined); }, 8000);
    return () => window.clearInterval(timer);
  }, [atDoor, reload]);

  if (!event || mine?.status !== "approved") {
    return <section className="mf tk-page">
      <a className="tk-back" {...linkTo("plans")}><Icon name="back" />My gatherings</a>
      <div className="disc-empty"><img className="empty-photo" src="/images/landing/tabla.webp" alt="" /><h1>No active pass</h1><p>A pass appears here once your place is confirmed.</p></div>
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

  const place = `${event.area}${event.city && event.city !== event.area ? `, ${event.city}` : ""}`;
  return <section className="mf tk-page">
    <a className="tk-back" {...linkTo("plans")}><Icon name="back" />My gatherings</a>
    <PaymentNudge request={mine} hostName={event.hostInfo?.name} onOpen={() => go("event", event.id)} />
    <article className="tk" aria-labelledby="pass-title" data-used={mine.checkedIn || undefined}>
      <Cover event={event} />
      <div className="tk-details">
        <h1 id="pass-title">{event.title}</h1>
        <dl>
          <div><dt>Date</dt><dd>{dateLabel(event.date)}</dd></div>
          <div><dt>Time</dt><dd>{timeLabel(event.time)}–{timeLabel(event.end)}</dd></div>
          <div><dt>Guest</dt><dd>{name}</dd></div>
          {event.hostInfo && <div><dt>Host</dt><dd>{event.hostInfo.name}</dd></div>}
          <div className="tk-wide"><dt>Where</dt><dd>{revealed ? event.address : place}</dd></div>
        </dl>
      </div>
      <div className="tk-lower"><div className="tk-stub">
        {mine.checkedIn
          ? <p className="tk-done" role="status"><Icon name="check" size={28} />Checked in. Enjoy the gathering!</p>
          : <>
            {qr ? <img className="tk-qr" src={qr} width={200} height={200} alt="Entry QR code. Show this to the host at the door." /> : <div className="tk-qr" aria-hidden="true" />}
            <p className="tk-code"><span className="live-sr-only">Entry code </span>{code}</p>
            <p>Show this at the door. Turn your screen brightness up if the scan is slow.</p>
          </>}
      </div></div>
    </article>
    <div className="tk-more">
      <div className="ev-buttons">
        <button type="button" className="mf-btn mf-btn--quiet" onClick={() => void savePass()} disabled={saving} aria-busy={saving || undefined}>{saving ? "Saving…" : "Save pass to phone"}</button>
        <button type="button" className="mf-btn mf-btn--quiet" onClick={() => go("room", event.id)}>Open room</button>
        <ShareCard event={event} kind="going" firstName={name !== "Guest" ? name.split(" ")[0] : undefined} />
      </div>
      <p>This pass is your ticket: don&apos;t post it. To tell friends you&apos;re going, share the card instead, which has no entry code.{!revealed && " The exact address shows here on the day."}</p>
      {revealed && event.venuePoint && <VenueMap point={event.venuePoint} title={event.title} />}
      {event.date >= today && <AddToCalendar event={event} />}
      {!mine.checkedIn && <CantMakeIt event={event} />}
    </div>
  </section>;
}

"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { useLive } from "@/components/live/LiveContext";

export default function PassView() {
  const { event, mine, profile, go, showError } = useLive();
  const [qr, setQr] = useState("");

  useEffect(() => {
    setQr("");
    if (mine?.status !== "approved" || !mine.token) return;
    QRCode.toDataURL(mine.token, { width: 240, margin: 1 }).then(setQr)
      .catch(() => showError("Could not draw the QR code. Use the entry code."));
  }, [mine?.token, mine?.status]);

  return <section className="live-panel"><button className="back" onClick={() => go("room")}>← Room</button>
    {!event || mine?.status !== "approved" ? <p>No active pass is available.</p> : <>
      <h1>Entry pass · {event.title}</h1>
      <p>{profile?.name} · {mine.checkedIn ? "Already checked in" : "Ready for check-in"}</p>
      {qr && <img src={qr} width={240} height={240} alt="Entry QR code" />}
      <p>Entry code: <code>{mine.ticketCode || mine.token}</code></p>
    </>}
  </section>;
}

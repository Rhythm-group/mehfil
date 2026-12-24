"use client";

import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { dateLabel } from "@/lib/formatters";
import { useLive } from "@/components/live/LiveContext";
import { livePost } from "@/lib/api/live";

export default function CheckinView() {
  const { event, isHost, busy, run, go, showError, today } = useLive();
  const [camera, setCamera] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const eventId = event?.id;

  const checkIn = (qrToken: string) => run(() => livePost("/organizer/check-in", { eventId, qrToken }), "Guest checked in.");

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
        const context = canvas.getContext("2d");
        const tick = () => {
          if (stopped) return;
          if (video.readyState === 4 && context) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            context.drawImage(video, 0, 0);
            const image = context.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(image.data, image.width, image.height);
            if (code) { setCamera(false); checkIn(code.data); return; }
          }
          frame = requestAnimationFrame(tick);
        };
        tick();
      } catch {
        setCamera(false);
        showError("Camera unavailable. Enter the guest's code instead.");
      }
    })();
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [camera, eventId, isHost]);

  return <section className="live-panel"><button className="back" onClick={() => go("host")}>← Host studio</button>
    {!event || !isHost ? <p>Only the event host can check guests in.</p> : <>
      <h1>Door check-in · {event.title}</h1>
      <p>Check-in opens on the gathering day, up to two hours before it starts, and closes when it ends. Used and removed passes are rejected.</p>
      {event.date !== today ? <p className="live-next-step">Come back on {dateLabel(event.date)} to check guests in.</p> : <>
        <form onSubmit={(e) => { e.preventDefault(); checkIn(String(new FormData(e.currentTarget).get("pass"))); }}>
          <label>Entry code <input name="pass" required autoComplete="off" /></label>
          <button className="primary" disabled={busy}>Check in guest</button>
        </form>
        {!camera ? <button className="secondary" onClick={() => setCamera(true)}>Scan QR with camera</button>
          : <><video ref={videoRef} playsInline muted className="live-video" aria-label="QR camera preview" /><button className="secondary" onClick={() => setCamera(false)}>Stop camera</button></>}
      </>}
    </>}
  </section>;
}

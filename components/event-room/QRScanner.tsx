import React from "react";
import type { Event } from "@/types";

export interface QRScannerProps {
  event: Event;
  user: string;
  camera: boolean;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  onToggleCamera: (open: boolean) => void;
  onScanToken: (token: string) => void;
}

export default function QRScanner({
  event,
  user,
  camera,
  videoRef,
  onToggleCamera,
  onScanToken,
}: QRScannerProps) {
  if (event.host !== user) {
    return <p>Only the host can check guests in.</p>;
  }

  return (
    <section className="scanner-panel">
      <h2>Scan a guest's QR</h2>
      <p>
        Scan an entry pass or enter its code. Removed and used passes are rejected.
      </p>
      <p className="verification-note">
        Guest requests and passes must be available on this device.
      </p>
      {camera ? (
        <>
          <video
            ref={videoRef}
            playsInline
            muted
            aria-label="Guest QR camera preview"
          />
          <p role="status">
            When the camera opens, hold the guest's entire QR inside the preview.
          </p>
          <button className="secondary" onClick={() => onToggleCamera(false)}>
            Stop camera
          </button>
        </>
      ) : (
        <button className="primary" onClick={() => onToggleCamera(true)}>
          Open camera scanner
        </button>
      )}
      <h3>No camera? Use an entry code.</h3>
      <p>The guest can find it under their QR pass.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onScanToken(String(new FormData(e.currentTarget).get("token")));
        }}
      >
        <label>
          Entry code
          <input name="token" required autoComplete="off" />
        </label>
        <button className="secondary">Validate & check in</button>
      </form>
    </section>
  );
}

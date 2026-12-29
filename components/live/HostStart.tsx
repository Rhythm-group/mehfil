"use client";

import { useLive } from "@/components/live/LiveContext";

/** Before someone can host: sign in and finish the profile. That's all it takes. */
export default function HostStart() {
  const { profile, signedIn, busy, run, reload, goThroughProfile } = useLive();
  if (!profile && signedIn) {
    return <section className="mf disc-empty"><h1>This page didn&apos;t load</h1><p>Check your connection and try again.</p><button className="mf-btn" disabled={busy} onClick={() => void run(reload, "")}>Try again</button></section>;
  }

  return <section className="mf hs">
    <div className="hs-photo"><img src="/images/landing/tiffin.webp" alt="" /></div>
    <div className="hs-main">
      <header>
        <h1>Host something small</h1>
        <p>A carrom board, a terrace, six people. You pick the day, the size of the group and who gets in.</p>
      </header>
      <ol className="hs-steps">
        <li aria-current="step">
          <span className="hs-n" aria-hidden="true">1</span>
          <div>
            <h2>Your details</h2>
            <p>Your name, email and date of birth.</p>
            <button className="mf-btn" onClick={() => goThroughProfile("host", "")}>{profile ? "Complete profile" : "Sign in to host"}</button>
          </div>
        </li>
        <li>
          <span className="hs-n" aria-hidden="true">2</span>
          <div><h2>Your first gathering</h2><p>Free or priced. If you charge, the money goes straight to you.</p></div>
        </li>
      </ol>
    </div>
  </section>;
}

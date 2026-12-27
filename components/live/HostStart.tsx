"use client";

import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/live/Art";
import { useLive } from "@/components/live/LiveContext";
import { useReturned } from "@/components/live/useReturned";
import { livePost, liveRequest } from "@/lib/api/live";
import { VERIFICATION_PROBLEMS } from "@/lib/hosting-setup";
import { profileIsComplete } from "@/lib/live-flow";

/** Before someone can host: the three steps, with the one they're on open. */
export default function HostStart({ result }: { result?: string }) {
  const { profile, signedIn, busy, run, reload, goThroughProfile } = useLive();
  if (!profile && signedIn) {
    return <section className="mf disc-empty"><h1>This page didn&apos;t load</h1><p>Check your connection and try again.</p><button className="mf-btn" disabled={busy} onClick={() => void run(reload, "")}>Try again</button></section>;
  }
  const step = profileIsComplete(profile) ? 2 : 1;

  return <section className="mf hs" data-back={result ? "" : undefined}>
    <div className="hs-photo"><img src="/images/landing/tiffin.webp" alt="" /></div>
    <div className="hs-main">
      <header>
        <h1>{step === 2 ? "One check, then you can host" : "Host something small"}</h1>
        <p>{step === 2 ? "Guests come to meet someone they don't know. Checking who hosts are is how they can trust it." : "A carrom board, a terrace, six people. You pick the day, the size of the group and who gets in."}</p>
      </header>
      <ol className="hs-steps">
        <Step n={1} title="Your details" now={step === 1} done={step > 1}>
          <p>Your name, email and date of birth.</p>
          {step === 1 && <button className="mf-btn" onClick={() => goThroughProfile("host", "")}>{profile ? "Complete profile" : "Sign in to host"}</button>}
        </Step>
        <Step n={2} title="Your ID" now={step === 2}>
          {step === 2 ? <IdCheck result={result} /> : <p>A quick check through DigiLocker, the government&apos;s document wallet.</p>}
        </Step>
        <Step n={3} title="Your first gathering">
          <p>Free or priced. If you charge, the money goes straight to you.</p>
        </Step>
      </ol>
    </div>
  </section>;
}

function Step({ n, title, now, done, children }: { n: number; title: string; now?: boolean; done?: boolean; children: React.ReactNode }) {
  return <li aria-current={now ? "step" : undefined} data-done={done || undefined}>
    <span className="hs-n" aria-hidden="true">{done ? <Icon name="check" /> : n}</span>
    <div><h2>{title}{done && <span className="live-sr-only">, done</span>}</h2>{children}</div>
  </li>;
}

function IdCheck({ result }: { result?: string }) {
  const [available, setAvailable] = useState<boolean | "loading" | "failed">("loading");
  const [agreed, setAgreed] = useState(false);
  const [unticked, setUnticked] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [problem, setProblem] = useState(result && result !== "verified" ? VERIFICATION_PROBLEMS[result] || VERIFICATION_PROBLEMS.failed : "");
  useReturned(() => setLeaving(false));

  const check = useCallback(async () => {
    setAvailable("loading");
    try { setAvailable((await liveRequest<{ available: boolean }>("/host/verification")).available); } catch { setAvailable("failed"); }
  }, []);
  useEffect(() => { void check(); }, [check]);

  const start = async (e: React.FormEvent) => {
    e.preventDefault();
    if (leaving) return;
    if (!agreed) { setUnticked(true); document.getElementById("id-agree")?.focus(); return; }
    setLeaving(true);
    setProblem("");
    try {
      const { url } = await livePost<{ url: string }>("/host/verification", {});
      window.location.assign(url); // Leaves Mehfil for DigiLocker, which sends them back to /host.
    } catch (error) {
      const text = (error as Error)?.message || "";
      setProblem(/too many/i.test(text) ? "That's five tries in an hour. Wait an hour, then start again." : "DigiLocker didn't open. Check your connection and try again.");
      setLeaving(false);
    }
  };

  return <form className="hs-id" noValidate onSubmit={start}>
    {problem && <p className="hs-problem" role="alert">{problem}</p>}
    <p>DigiLocker is the government&apos;s document wallet. You&apos;ll leave Mehfil, sign in with the mobile number linked to your Aadhaar, and allow Mehfil to read your details. Then you come straight back. You have 10 minutes once you start.</p>
    <dl className="hs-keep">
      <div><dt>We keep</dt><dd>Your name as it is on Aadhaar, the last four digits, and a one-way code so the same ID can&apos;t open a second host account.</dd></div>
      <div><dt>We never keep</dt><dd>Your full Aadhaar number or the document itself.</dd></div>
      <div><dt>Guests see</dt><dd>That your ID is verified. Nothing from your Aadhaar.</dd></div>
    </dl>
    {available === "loading" ? <p className="mf-hint" role="status">Checking that DigiLocker is available…</p>
      : available === "failed" ? <div className="hs-stop"><p><strong>We couldn&apos;t check whether DigiLocker is available.</strong></p><button type="button" className="mf-btn" onClick={() => void check()}>Try again</button></div>
      : !available ? <div className="hs-stop"><p><strong>ID checks aren&apos;t open yet.</strong> We&apos;re finishing the DigiLocker connection, so nobody can start hosting just now. Your details are saved for when it opens.</p></div>
      : <>
        <div className="mf-group">
          <label className="hs-agree"><input type="checkbox" id="id-agree" checked={agreed} aria-invalid={unticked || undefined} aria-describedby={unticked ? "id-agree-error" : undefined}
            onChange={(e) => { setAgreed(e.target.checked); setUnticked(false); }} /><span>I agree to share my Aadhaar details from DigiLocker with Mehfil to verify my identity as a host.</span></label>
          {unticked && <p className="mf-error" id="id-agree-error" role="alert">Tick the box to agree first.</p>}
        </div>
        <button className="mf-btn" disabled={leaving} aria-busy={leaving || undefined}>{leaving ? "Opening DigiLocker" : "Verify with DigiLocker"}</button>
      </>}
  </form>;
}

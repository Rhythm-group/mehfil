"use client";

import { useEffect, useRef, useState } from "react";
import Cover from "@/components/ui/Cover";
import { liveAuth, liveRequest } from "@/lib/api/live";
import { dateLabel, timeLabel } from "@/lib/formatters";
import { nationalDigits, signInProblem } from "@/lib/sign-in";
import type { Event } from "@/types/domain";
import { useLive } from "./LiveContext";
import type { View } from "./routes";

const EVENT_VIEWS: View[] = ["event", "room", "pass", "reviews", "checkin"];
const WHY: Partial<Record<View, string>> = {
  host: "Sign in to open Host studio.", create: "Sign in to host a gathering.", plans: "Sign in to see your gatherings.", person: "Sign in to go back to their profile.",
};

/** Photos spread out like prints on a table, from the bottom up. */
const SPREAD = ["clay", "cricket", "tabla", "carrom", "books", "tiffin"];

// Phones often close the browser tab while someone is reading the text message, so the number is kept
// for this tab until they are in.
const KEY = "mehfil-signin";
type Sent = { phone: string; resendAt: number };
function sentBefore(): Sent | null {
  try {
    const sent = JSON.parse(window.sessionStorage.getItem(KEY) || "null") as Sent | null;
    // Codes last an hour at most.
    return sent && /^\d{10}$/.test(sent.phone) && Date.now() < sent.resendAt + 3_600_000 ? sent : null;
  } catch { return null; }
}
function remember(sent: Sent | null) {
  try { if (sent) window.sessionStorage.setItem(KEY, JSON.stringify(sent)); else window.sessionStorage.removeItem(KEY); } catch { /* Only a convenience. */ }
}

/** The gathering someone is signing in for, so they can see they haven't lost it. */
function useDestination() {
  const { returnTo, state, feed } = useLive();
  const id = returnTo && EVENT_VIEWS.includes(returnTo.view) ? returnTo.id : "";
  const [fetched, setFetched] = useState<Event | null>(null);
  const known = [...state.events, ...feed].find((e) => e.id === id) || (fetched?.id === id ? fetched : undefined);
  const missing = Boolean(id) && !known;
  useEffect(() => {
    if (!missing) return;
    let active = true;
    liveRequest<Event>(`/events/${encodeURIComponent(id)}`).then((event) => { if (active) setFetched(event); }).catch(() => undefined);
    return () => { active = false; };
  }, [missing, id]);
  return known;
}

type Props = {
  /** The code was accepted: keep this screen up until the account has loaded. */
  onEntering: (entering: boolean) => void;
  /** The account has loaded. */
  onIn: () => void;
};

export default function SignIn({ onEntering, onIn }: Props) {
  const { returnTo, reload, linkTo, profile } = useLive();
  const event = useDestination();
  const [before] = useState(sentBefore);
  const [phone, setPhone] = useState(before?.phone || "");
  const [step, setStep] = useState<"number" | "code" | "opening" | "opened">(before ? "code" : "number");
  const [code, setCode] = useState("");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [resent, setResent] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  // When another code may be requested (Supabase allows one per number per minute). Kept as a time,
  // not a ticking counter, so it stays right while the person is in their messages app.
  const [resendAt, setResendAt] = useState(before?.resendAt || 0);
  const [now, setNow] = useState(() => Date.now());
  const cooldown = Math.max(0, Math.ceil((resendAt - now) / 1000));
  useEffect(() => {
    if (resendAt <= Date.now()) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [resendAt]);
  useEffect(() => { if (step === "opened" && profile) onIn(); }, [step, profile, onIn]);

  const codeSent = (seconds: number) => {
    const at = Date.now() + seconds * 1000;
    setNow(Date.now());
    setResendAt(at);
    remember({ phone, resendAt: at });
    setStep("code");
  };

  const send = async () => {
    if (working) return;
    setError("");
    setResent(false);
    if (!/^\d{10}$/.test(phone)) { setError("Enter your 10-digit mobile number."); field.current?.focus(); return; }
    const again = step === "code";
    // Back from "Change number" with the same number: the code already sent still works.
    if (cooldown > 0 && phone === sentBefore()?.phone) { setStep("code"); return; }
    setWorking(true);
    try {
      const { error } = await liveAuth().auth.signInWithOtp({ phone: `+91${phone}` });
      if (error) throw error;
      codeSent(60);
      setResent(again);
    } catch (problem) {
      const { text, wait } = signInProblem(problem, "send");
      if (wait) codeSent(wait);
      setError(text);
    } finally { setWorking(false); }
  };

  const open = async () => {
    setStep("opening");
    // Signing in makes the app reload by itself a moment later. Go after it, so this one is the last.
    await new Promise((resolve) => window.setTimeout(resolve, 0));
    await reload().catch(() => undefined);
    setStep("opened");
  };

  const verify = async (token: string) => {
    if (working) return;
    setError("");
    setResent(false);
    if (token.length < 6) { setError("Enter all 6 digits from the text message."); field.current?.focus(); return; }
    setWorking(true);
    onEntering(true);
    try {
      const { error } = await liveAuth().auth.verifyOtp({ phone: `+91${phone}`, token, type: "sms" });
      if (error) throw error;
      remember(null);
      await open();
    } catch (problem) {
      onEntering(false);
      setError(signInProblem(problem, "verify").text);
      setCode("");
      field.current?.focus();
    } finally { setWorking(false); }
  };

  const problem = error && <p className="mf-error" id="signin-error" role="alert">{error}</p>;
  const described = error ? "signin-error" : undefined;

  if (step === "opening" || step === "opened") return <section className="mf si" data-plain>
    <div className="si-form">
      {step === "opening" || profile ? <><h1>Opening your account</h1><p role="status" className="si-wait">One second.</p></>
        : <><h1>Almost there</h1>
          <p role="alert">You&apos;re signed in, but your account didn&apos;t load. Check your internet and try again.</p>
          <button type="button" className="mf-btn" onClick={() => void open()}>Try again</button></>}
    </div>
  </section>;

  return <section className="mf si" data-plain={step === "code" || Boolean(event) || undefined}>
    {/* Lazy, so photos a small screen or a later step hides are never downloaded. */}
    <div className="si-photo">{SPREAD.map((name) => <img key={name} data-photo={name} src={`/images/landing/${name}.webp`} loading="lazy" alt="" />)}</div>
    <div className="si-form">
      {event && <a className="si-event" {...linkTo("event", event.id)}>
        <Cover event={event} thumbnail />
        <span><small>You&apos;re signing in for</small><strong>{event.title}</strong><span>{dateLabel(event.date)}, {timeLabel(event.time)}. {event.area}</span></span>
      </a>}
      {step === "number" ? <>
        <div>
          <h1>Come on in</h1>
          <p>{!event && returnTo && WHY[returnTo.view] ? `${WHY[returnTo.view]} ` : ""}New here or coming back, it&apos;s the same: enter your number and we&apos;ll text you a code. No password.</p>
        </div>
        <form noValidate onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <label className="mf-field" htmlFor="signin-phone">Mobile number</label>
          <div className="si-phone"><span aria-hidden="true">+91</span>
            <input ref={field} id="signin-phone" type="tel" inputMode="numeric" autoComplete="tel-national" value={phone} aria-invalid={Boolean(error) || undefined} aria-describedby={described}
              onChange={(e) => { setPhone(nationalDigits(e.target.value)); setError(""); }} /></div>
          {problem}
          <button className="mf-btn" disabled={working} aria-busy={working || undefined}>{working ? "Sending" : "Text me a code"}</button>
        </form>
        <p className="si-small">By continuing you agree to our <a href="/legal/terms/">terms</a> and <a href="/legal/guidelines/">community guidelines</a>. Our <a href="/legal/privacy/">privacy notice</a> says what we keep.</p>
      </> : <>
        <div>
          <h1>Check your texts</h1>
          <p>We sent a 6-digit code to <strong className="si-number">+91 {phone.slice(0, 5)} {phone.slice(5)}</strong>. <button type="button" className="live-link-button" onClick={() => { setStep("number"); setCode(""); setError(""); }}>Change number</button></p>
        </div>
        <form noValidate onSubmit={(e) => { e.preventDefault(); void verify(code); }}>
          <label className="mf-field" htmlFor="signin-code">Code from the text message</label>
          <div className="si-code" data-bad={Boolean(error) || undefined}>
            {/* One real field, so autofill and paste work; the boxes only draw what is in it. */}
            <input ref={field} id="signin-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} autoFocus readOnly={working} aria-invalid={Boolean(error) || undefined} aria-describedby={described}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, "").slice(0, 6);
                setCode(digits);
                setError("");
                if (digits.length === 6 && digits !== code) void verify(digits);
              }} />
            {[0, 1, 2, 3, 4, 5].map((i) => <i key={i} aria-hidden="true" data-next={i === Math.min(code.length, 5) || undefined}>{code[i]}</i>)}
          </div>
          {problem}
          <button className="mf-btn" disabled={working} aria-busy={working || undefined}>{working ? "Checking" : "Continue"}</button>
        </form>
        <p className="si-small">
          {resent && <span role="status">New code sent. </span>}
          {cooldown > 0
            ? <span aria-live="off">Didn&apos;t get it? You can get a new code in {Math.floor(cooldown / 60)}:{String(cooldown % 60).padStart(2, "0")}.</span>
            : <>Didn&apos;t get it? <button type="button" className="live-link-button" disabled={working} onClick={() => void send()}>Send a new code</button></>}
        </p>
      </>}
    </div>
  </section>;
}

"use client";

import { useState } from "react";
import type { Profile } from "@/types/auth";
import { liveAuth, liveRequest } from "@/lib/api/live";
import { profileIsComplete } from "@/lib/live-flow";
import { useLive } from "@/components/live/LiveContext";

/** Keeps a pasted "+91 98765 43210" or "098765…" to the ten national digits. */
function nationalDigits(value: string) {
  const digits = value.replace(/\D/g, "");
  const trimmed = digits.length > 10 && digits.startsWith("91") ? digits.slice(2)
    : digits.length > 10 && digits.startsWith("0") ? digits.slice(1) : digits;
  return trimmed.slice(0, 10);
}

export default function ProfileView() {
  const { profile, returnTo, setReturnTo, go, run, reload, busy, setBusy, setNotice, showError, clearPrivateData, today } = useLive();
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);

  const sendOtp = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setNotice("");
    try {
      if (!/^\d{10}$/.test(phone)) throw new Error("Enter a 10-digit Indian phone number.");
      const { error } = await liveAuth().auth.signInWithOtp({ phone: `+91${phone}` });
      if (error) throw error;
      setOtpSent(true);
      setNotice("Check your phone for the sign-in code.");
    } catch (error) { showError(error); }
    finally { setBusy(false); }
  };

  const verifyOtp = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setNotice("");
    try {
      const { error } = await liveAuth().auth.verifyOtp({ phone: `+91${phone}`, token: otp, type: "sms" });
      if (error) throw error;
      await reload();
      const signedInProfile = await liveRequest<Profile>("/users/me");
      setOtpSent(false);
      setOtp("");
      if (returnTo && profileIsComplete(signedInProfile)) {
        go(returnTo.view, returnTo.id, "", true);
        setReturnTo(null);
        setNotice("Signed in. You can continue where you left off.");
      } else {
        setNotice(profileIsComplete(signedInProfile)
          ? "Signed in. Your gatherings are ready."
          : "Signed in. Add your name, email, and date of birth to continue.");
      }
    } catch (error) { showError(error); }
    finally { setBusy(false); }
  };

  const nextLabel = returnTo?.view === "host" ? "continue to Host studio" : returnTo?.view === "create" ? "host a meetup"
    : returnTo?.view === "plans" ? "see your gatherings" : "return to your gathering";

  return <section className="live-panel">
    <h1>{profile ? "Your profile" : "Sign in"}</h1>
    {returnTo && <p className="live-next-step">Next: {nextLabel}.</p>}
    {!profile ? <>
      <p>Enter your mobile number and we'll text you a code. No password needed.</p>
      <form onSubmit={sendOtp}>
        <label>Mobile number <span className="live-phone-field"><span aria-hidden="true">+91</span><input inputMode="numeric" autoComplete="tel-national" placeholder="98765 43210" pattern="[0-9]{10}" onInvalid={(e) => e.currentTarget.setCustomValidity("Enter your 10-digit mobile number.")} onInput={(e) => e.currentTarget.setCustomValidity("")} value={phone} onChange={(e) => setPhone(nationalDigits(e.target.value))} required /></span></label>
        <button className={otpSent ? "secondary" : "primary"} disabled={busy}>{otpSent ? "Send a new code" : "Send code"}</button>
      </form>
      {otpSent && <form onSubmit={verifyOtp}><label>Code from the text message <input inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit code" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} required /></label><button className="primary" disabled={busy}>Verify and sign in</button></form>}
    </> : <>
      <p>{profile.phone} · {profile.hostVerified ? "Approved host" : "Guest account"}</p>
      {!profileIsComplete(profile) && <p>Hosts see your name when you ask to join. We use your email for updates about your gatherings, and your date of birth for gatherings with an age limit.</p>}
      {returnTo && profileIsComplete(profile) && <button className="primary" onClick={() => { go(returnTo.view, returnTo.id); setReturnTo(null); }}>Continue</button>}
      <form key={profile.id} onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        run(() => liveRequest("/users/me", { method: "PATCH", body: JSON.stringify(Object.fromEntries(form)) }), "Profile saved.")
          .then((saved) => { if (saved && returnTo) { go(returnTo.view, returnTo.id, "", true); setReturnTo(null); } });
      }}>
        <label>Name <input name="name" defaultValue={profile.name === "New member" ? "" : profile.name} required maxLength={80} /></label>
        <label>Email <input name="email" type="email" defaultValue={profile.email} required maxLength={160} /></label>
        <label>Date of birth <input name="dob" type="date" max={today} defaultValue={profile.dob || ""} required /></label>
        <button className={returnTo && profileIsComplete(profile) ? "secondary" : "primary"} disabled={busy}>Save profile</button>
      </form>
      <button className="secondary" disabled={busy} onClick={() => run(async () => {
        const { error } = await liveAuth().auth.signOut();
        if (error) throw error;
        clearPrivateData();
        setReturnTo(null);
        go("discover", "");
      }, "Signed out.")}>Sign out</button>
    </>}
  </section>;
}

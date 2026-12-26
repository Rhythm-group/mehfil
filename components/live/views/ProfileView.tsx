"use client";

import AccountData from "@/components/live/AccountData";
import { withStop } from "@/lib/formatters";
import ProfilePhoto from "@/components/live/ProfilePhoto";
import { LIVE_CATEGORIES } from "@/lib/live-categories";
import NotificationSettings from "@/components/live/NotificationSettings";
import { disablePush } from "@/lib/push-client";
import { openPicker } from "@/components/live/openPicker";
import { useEffect, useState } from "react";
import type { Profile } from "@/types/auth";
import { liveAuth, liveRequest } from "@/lib/api/live";
import { profileIsComplete } from "@/lib/live-flow";
import { useLive } from "@/components/live/LiveContext";
import { readSocialFields, SocialFields, type SocialErrors } from "@/components/live/SocialLinks";

/** Keeps a pasted "+91 98765 43210" or "098765…" to the ten national digits. */
function nationalDigits(value: string) {
  const digits = value.replace(/\D/g, "");
  const trimmed = digits.length > 10 && digits.startsWith("91") ? digits.slice(2)
    : digits.length > 10 && digits.startsWith("0") ? digits.slice(1) : digits;
  return trimmed.slice(0, 10);
}

export default function ProfileView() {
  const { profile, returnTo, setReturnTo, go, run, reload, busy, setBusy, setNotice, showError, clearPrivateData, today, state, linkTo } = useLive();
  const [bioLength, setBioLength] = useState(profile?.bio?.length || 0);
  const [interests, setInterests] = useState<string[]>(profile?.interests || []);
  const [socialErrors, setSocialErrors] = useState<SocialErrors>({});
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  // When another code may be requested (Supabase allows one per number per minute). Kept as a time,
  // not a ticking counter, so it stays right while the person is in their messages app.
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const cooldown = Math.max(0, Math.ceil((resendAt - now) / 1000));
  useEffect(() => {
    if (resendAt <= Date.now()) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [resendAt]);
  const setCooldown = (seconds: number) => { setNow(Date.now()); setResendAt(Date.now() + seconds * 1000); };

  const sendOtp = async (e?: React.SubmitEvent<HTMLFormElement>) => {
    e?.preventDefault();
    if (cooldown > 0) return;
    setBusy(true);
    setNotice("");
    try {
      if (!/^\d{10}$/.test(phone)) throw new Error("Enter a 10-digit Indian phone number.");
      const { error } = await liveAuth().auth.signInWithOtp({ phone: `+91${phone}` });
      if (error) throw error;
      setOtpSent(true);
      setCooldown(60);
      setNotice("Check your phone for the sign-in code.");
    } catch (error) {
      // "For security purposes, you can only request this after 42 seconds."
      const wait = /after (\d+) seconds?/i.exec((error as Error)?.message || "");
      if (wait) { setCooldown(Number(wait[1])); setOtpSent(true); setNotice(`A code was sent recently. You can ask for another in ${wait[1]} seconds.`); }
      else showError(error);
    }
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
        setNotice("Welcome back. You can continue where you left off.");
      } else {
        setNotice(profileIsComplete(signedInProfile)
          ? "Welcome back. Your gatherings are ready."
          : "Welcome to Mehfil! Add your name, email and date of birth to finish setting up your account.");
      }
    } catch (error) { showError(error); }
    finally { setBusy(false); }
  };

  const nextLabel = returnTo?.view === "host" ? "continue to Host studio" : returnTo?.view === "create" ? "host a meetup"
    : returnTo?.view === "plans" ? "see your gatherings" : "return to your gathering";

  return <section className="live-panel">
    <h1>{profile ? "Your profile" : "Sign in or sign up"}</h1>
    {returnTo && <p className="live-next-step">Next: {nextLabel}.</p>}
    {!profile ? <>
      <p>Enter your mobile number and we&apos;ll text you a code. No password needed.</p>
      <p className="live-hint">New to Mehfil? It&apos;s the same steps: if the number is new, we&apos;ll create your account once it&apos;s verified.</p>
      {!otpSent ? <form onSubmit={sendOtp}>
        <label>Mobile number <span className="live-phone-field"><span aria-hidden="true">+91</span><input inputMode="numeric" autoComplete="tel-national" placeholder="98765 43210" pattern="[0-9]{10}" onInvalid={(e) => e.currentTarget.setCustomValidity("Enter your 10-digit mobile number.")} onInput={(e) => e.currentTarget.setCustomValidity("")} value={phone} onChange={(e) => setPhone(nationalDigits(e.target.value))} required /></span></label>
        <button className="primary" disabled={busy}>Send code</button>
      </form> : <>
        <p className="live-otp-sent">Code sent to <strong>+91 {phone.slice(0, 5)} {phone.slice(5)}</strong> · <button type="button" className="live-link-button" onClick={() => { setOtpSent(false); setOtp(""); }}>Change number</button></p>
        <form onSubmit={verifyOtp}>
          <label>Code from the text message <input inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit code" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} required autoFocus /></label>
          <button className="primary" disabled={busy}>Verify and continue</button>
        </form>
        <p className="live-otp-resend">
          {cooldown > 0
            ? <span aria-live="off">Didn&apos;t get it? You can ask for a new code in 0:{String(cooldown).padStart(2, "0")}.</span>
            : <>Didn&apos;t get it? <button type="button" className="live-link-button" disabled={busy} onClick={() => void sendOtp()}>Resend code</button></>}
        </p>
      </>}
    </> : <>
      <p>{profile.phone} · {profile.hostVerified ? "Approved host" : "Guest account"}</p>
      {!profileIsComplete(profile) && <p>Hosts see your name when you ask to join. {profile.emailDelivery ? "We email you when hosts reply and before your gatherings, and" : "We"} use your date of birth for gatherings with an age limit.</p>}
      {returnTo && profileIsComplete(profile) && <button className="primary" onClick={() => { go(returnTo.view, returnTo.id); setReturnTo(null); }}>Continue</button>}
      {profileIsComplete(profile) && <ProfilePhoto profile={profile} />}
      <form key={profile.id} onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const { socials, errors } = profileIsComplete(profile) ? readSocialFields(form) : { socials: undefined, errors: {} };
        setSocialErrors(errors);
        if (Object.keys(errors).length) {
          document.getElementById(`social-${Object.keys(errors)[0]}`)?.focus();
          return;
        }
        const fields = { name: form.get("name"), email: form.get("email"), dob: form.get("dob"),
          ...(profileIsComplete(profile) ? { bio: String(form.get("bio") || ""), interests: form.getAll("interests"), socials } : {}) };
        run(() => liveRequest("/users/me", { method: "PATCH", body: JSON.stringify(fields) }), "Profile saved.")
          .then((saved) => { if (saved && returnTo) { go(returnTo.view, returnTo.id, "", true); setReturnTo(null); } });
      }}>
        <label>Name <input name="name" defaultValue={profile.name === "New member" ? "" : profile.name} required maxLength={80} /></label>
        <label>Email <input name="email" type="email" defaultValue={profile.email} required maxLength={160} /></label>
        <label>Date of birth <input name="dob" onClick={openPicker} type="date" max={today} defaultValue={profile.dob || ""} required /></label>
        {profileIsComplete(profile) && <>
          <label>About me <span className="live-optional">(optional)</span>
            <textarea name="bio" rows={2} maxLength={160} defaultValue={profile.bio || ""} placeholder="A line about you, e.g. “Weekend cyclist, always up for board games.”" onInput={(e) => setBioLength(e.currentTarget.value.length)} />
            <span className="live-hint">{160 - bioLength} characters left · Shown on your profile and to hosts when you ask to join.</span>
          </label>
          <fieldset className="live-interest-picker">
            <legend>Interests <span className="live-optional">(up to 5)</span></legend>
            {LIVE_CATEGORIES.map((name) => <label key={name}>
              <input type="checkbox" name="interests" value={name} checked={interests.includes(name)}
                disabled={!interests.includes(name) && interests.length >= 5}
                onChange={(e) => setInterests((current) => e.target.checked ? [...current, name] : current.filter((i) => i !== name))} />
              <span>{name}</span>
            </label>)}
          </fieldset>
          <SocialFields socials={profile.socials} errors={socialErrors} />
        </>}
        <button className={returnTo && profileIsComplete(profile) ? "secondary" : "primary"} disabled={busy}>Save profile</button>
      </form>
      {profileIsComplete(profile) && <a className="live-link-button live-own-profile" {...linkTo("person", profile.id)}>See your profile as others see it</a>}
      {profileIsComplete(profile) && <NotificationSettings key={`${profile.email}:${profile.emailVerified}`} />}
      {state.blocked.length > 0 && <section className="live-blocked" aria-labelledby="blocked-heading">
        <h2 id="blocked-heading">People you&apos;ve blocked</h2>
        <p className="live-hint">They can&apos;t ask to join your gatherings, and their messages are hidden from you. They aren&apos;t told.</p>
        <ul>{state.blocked.map((person) => <li key={person.id}>
          <span>{person.name}</span>
          <button type="button" className="secondary" disabled={busy} onClick={() => run(() => liveRequest(`/people/${encodeURIComponent(person.id)}/block`, { method: "DELETE" }), withStop(`You unblocked ${person.name}`))}>Unblock</button>
        </li>)}</ul>
      </section>}
      {profileIsComplete(profile) && <AccountData />}
      <button className="secondary" disabled={busy} onClick={() => run(async () => {
        // This phone's notifications belong to this account; stop them before signing out.
        await disablePush();
        const { error } = await liveAuth().auth.signOut();
        if (error) throw error;
        clearPrivateData();
        setReturnTo(null);
        go("discover", "");
      }, "Signed out.")}>Sign out</button>
    </>}
  </section>;
}

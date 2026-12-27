"use client";

import { useEffect, useRef, useState } from "react";
import { livePost, liveRequest } from "@/lib/api/live";
import { DEFAULT_EMAIL_PREFS, type EmailCategory, type EmailPrefs } from "@/lib/notification-copy";
import { currentSubscription, disablePush, enablePush, needsHomeScreen, pushAvailable } from "@/lib/push-client";
import { Icon } from "./Art";
import { useLive } from "./LiveContext";

const OPTIONS: Array<{ key: EmailCategory; label: string; hint: string; hostOnly?: boolean }> = [
  { key: "updates", label: "Replies to my requests", hint: "When a host accepts or declines you, a place opens up, or a gathering is cancelled." },
  { key: "reminders", label: "Reminders", hint: "The evening before and the morning of a gathering, and a feedback request after." },
  { key: "followedHosts", label: "Hosts I follow", hint: "When a host you follow publishes a new gathering." },
  { key: "hostAlerts", label: "Host alerts", hint: "New requests, guests who can't make it, a full gathering, and a summary the day before.", hostOnly: true },
];

type PhoneState = "checking" | "off" | "on" | "home-screen" | "blocked";

/**
 * How Mehfil reaches you outside the app: email (once the address is confirmed) and this phone.
 * The same choices of what to hear about apply to both. Hidden when neither is set up on the site.
 */
export default function NotificationSettings() {
  const { profile, reload, showError } = useLive();
  const [prefs, setPrefs] = useState<EmailPrefs>(profile?.emailPrefs || DEFAULT_EMAIL_PREFS);
  const [saving, setSaving] = useState<EmailCategory | null>(null);
  const [sending, setSending] = useState(false);
  const [phone, setPhone] = useState<PhoneState>("checking");
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [canPush, setCanPush] = useState(false);
  const box = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const available = pushAvailable();
    setCanPush(available);
    if (!available) return;
    if (needsHomeScreen()) { setPhone("home-screen"); return; }
    if (Notification.permission === "denied") { setPhone("blocked"); return; }
    currentSubscription().then((sub) => setPhone(sub ? "on" : "off")).catch(() => setPhone("off"));
  }, []);

  const email = Boolean(profile?.emailDelivery && profile.email);
  const shown = email || canPush;
  // Emails and the bell link here with #notifications.
  useEffect(() => {
    const show = () => {
      if (!shown || window.location.hash !== "#notifications" || !box.current) return;
      box.current.open = true;
      box.current.scrollIntoView();
    };
    show();
    window.addEventListener("hashchange", show);
    return () => window.removeEventListener("hashchange", show);
  }, [shown]);
  if (!profile || !shown) return null;

  const resend = async () => {
    setSending(true);
    setStatus("");
    try {
      await livePost("/users/me/email-verification", {});
      setStatus(`We sent a new link to ${profile.email}.`);
    } catch (error) { showError(error); } finally { setSending(false); }
  };

  const togglePhone = async (on: boolean) => {
    setPhoneBusy(true);
    setStatus("");
    try {
      if (on) { await enablePush(); setPhone("on"); setStatus("Notifications are on for this phone."); }
      else { await disablePush(); setPhone("off"); setStatus("Notifications are off for this phone."); }
    } catch (error) {
      if (Notification.permission === "denied") setPhone("blocked");
      showError(error);
    } finally { setPhoneBusy(false); }
  };

  const toggle = async (key: EmailCategory, value: boolean) => {
    if (saving) return;
    setPrefs((current) => ({ ...current, [key]: value }));
    setSaving(key);
    setStatus("");
    try {
      await liveRequest("/users/me", { method: "PATCH", body: JSON.stringify({ emailPrefs: { [key]: value } }) });
      setStatus("Saved.");
      await reload();
    } catch (error) {
      setPrefs((current) => ({ ...current, [key]: !value }));
      showError(error);
    } finally { setSaving(null); }
  };

  const confirmed = Boolean(profile.emailVerified);
  return <details ref={box} id="notifications" open={(email && !confirmed) || undefined}>
    <summary><h2>Notifications</h2>{email && !confirmed && <span data-todo>Confirm your email</span>}</summary>
    <div>
      <ul className="pf-rows">
        {email && <li>
          <div><strong>Email</strong>
            {confirmed ? <p><Icon name="check" size={18} /> {profile.email} is confirmed.</p>
              : profile.emailLinkSent ? <p>Confirm your email to get updates. We sent a link to {profile.email}. It works for 3 days.</p>
              : <p>Confirm your email to get updates. We&apos;ll send a link to {profile.email}.</p>}</div>
          {!confirmed && <button type="button" className="mf-btn mf-btn--quiet mf-btn--small" onClick={() => void resend()} disabled={sending} aria-busy={sending || undefined}>{sending ? "Sending" : profile.emailLinkSent ? "Send a new link" : "Send the link"}</button>}
        </li>}
        {canPush && phone !== "checking" && <li>
          <div><strong>This phone</strong>
            {phone === "on" && <p><Icon name="check" size={18} /> Notifications are on.</p>}
            {phone === "off" && <p>Hear it when hosts reply and before your gatherings.</p>}
            {phone === "home-screen" && <p>On iPhone, add Mehfil to your Home Screen first: tap Share, then Add to Home Screen. Open it from there and turn notifications on here.</p>}
            {phone === "blocked" && <p>Notifications are blocked for Mehfil. Allow them in your browser or phone settings to get them here.</p>}</div>
          {(phone === "on" || phone === "off") && <button type="button" className="mf-btn mf-btn--quiet mf-btn--small" disabled={phoneBusy} aria-busy={phoneBusy || undefined} onClick={() => void togglePhone(phone === "off")}>{phone === "on" ? "Turn off" : phoneBusy ? "Turning on" : "Turn on"}</button>}
        </li>}
      </ul>
      <fieldset className="pf-switches">
        <legend className="mf-field">Tell me about</legend>
        {OPTIONS.filter((option) => !option.hostOnly || profile.hostVerified).map((option) =>
          <label key={option.key}>
            <span><strong>{option.label}</strong><span className="mf-hint">{option.hint}</span></span>
            <input type="checkbox" className="mf-switch" checked={prefs[option.key]} aria-busy={saving === option.key || undefined} onChange={(e) => void toggle(option.key, e.target.checked)} />
          </label>)}
      </fieldset>
      <p className="mf-hint">These apply to email and this phone. Whatever you choose, it&apos;s all under the bell in Mehfil too.</p>
      <p className="mf-hint" role="status">{status}</p>
    </div>
  </details>;
}

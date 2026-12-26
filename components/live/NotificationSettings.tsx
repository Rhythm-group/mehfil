"use client";

import { useEffect, useState } from "react";
import { livePost, liveRequest } from "@/lib/api/live";
import { DEFAULT_EMAIL_PREFS, type EmailCategory, type EmailPrefs } from "@/lib/notification-copy";
import { currentSubscription, disablePush, enablePush, needsHomeScreen, pushAvailable } from "@/lib/push-client";
import { useLive } from "./LiveContext";

const OPTIONS: Array<{ key: EmailCategory; label: string; hint: string; hostOnly?: boolean }> = [
  { key: "updates", label: "Updates on my requests", hint: "When a host accepts or declines you, a place opens up, or a gathering is cancelled." },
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

  useEffect(() => {
    const available = pushAvailable();
    setCanPush(available);
    if (!available) return;
    if (needsHomeScreen()) { setPhone("home-screen"); return; }
    if (Notification.permission === "denied") { setPhone("blocked"); return; }
    currentSubscription().then((sub) => setPhone(sub ? "on" : "off")).catch(() => setPhone("off"));
  }, []);

  const email = Boolean(profile?.emailDelivery && profile.email);
  if (!profile || (!email && !canPush)) return null;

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
    setPrefs((current) => ({ ...current, [key]: value }));
    setSaving(key);
    setStatus("");
    try {
      await liveRequest("/users/me", { method: "PATCH", body: JSON.stringify({ emailPrefs: { [key]: value } }) });
      setStatus("Notification settings saved.");
      await reload();
    } catch (error) {
      setPrefs((current) => ({ ...current, [key]: !value }));
      showError(error);
    } finally { setSaving(null); }
  };

  return <section className="live-email-settings" aria-labelledby="notification-settings-heading">
    <h2 id="notification-settings-heading">Notifications</h2>
    {email && (profile.emailVerified
      ? <p className="live-email-status" data-confirmed><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg><span>Email: <strong>{profile.email}</strong> is confirmed.</span></p>
      : <div className="live-email-status">
        {profile.emailLinkSent
          ? <p><strong>Confirm your email to get updates.</strong> We sent a link to {profile.email}. It works for 3 days.</p>
          : <p><strong>Confirm your email to get updates.</strong> We&apos;ll send a link to {profile.email}.</p>}
        <button type="button" className="secondary" onClick={() => void resend()} disabled={sending} aria-busy={sending || undefined}>{sending ? "Sending…" : profile.emailLinkSent ? "Send a new link" : "Send confirmation link"}</button>
      </div>)}
    {canPush && phone !== "checking" && <div className="live-email-status" data-confirmed={phone === "on" || undefined}>
      {phone === "on" && <><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg><p>Notifications are on for this phone.</p><button type="button" className="secondary" disabled={phoneBusy} onClick={() => void togglePhone(false)}>Turn off</button></>}
      {phone === "off" && <><p><strong>Get notifications on this phone</strong> when hosts reply and before your gatherings.</p><button type="button" className="secondary" disabled={phoneBusy} aria-busy={phoneBusy || undefined} onClick={() => void togglePhone(true)}>{phoneBusy ? "Turning on…" : "Turn on"}</button></>}
      {phone === "home-screen" && <p><strong>Notifications on iPhone:</strong> add Mehfil to your Home Screen first (tap Share, then Add to Home Screen), open it from there, and turn them on here.</p>}
      {phone === "blocked" && <p><strong>Notifications are blocked for Mehfil.</strong> Allow them in your browser or phone settings to get them here.</p>}
    </div>}
    <fieldset className="live-choice-group">
      <legend>Notify me about</legend>
      {OPTIONS.filter((option) => !option.hostOnly || profile.hostVerified).map((option) =>
        <label key={option.key} className="live-choice live-choice--described">
          <input type="checkbox" checked={prefs[option.key]} disabled={saving === option.key} onChange={(e) => void toggle(option.key, e.target.checked)} />
          <span><strong>{option.label}</strong><span className="live-hint">{option.hint}</span></span>
        </label>)}
      <p className="live-hint">These apply to email and this phone. Whatever you choose, updates also appear under the bell in Mehfil.</p>
    </fieldset>
    <p className="live-email-saved" role="status">{status}</p>
  </section>;
}

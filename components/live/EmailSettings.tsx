"use client";

import { useState } from "react";
import { livePost, liveRequest } from "@/lib/api/live";
import { DEFAULT_EMAIL_PREFS, type EmailCategory, type EmailPrefs } from "@/lib/notification-copy";
import { useLive } from "./LiveContext";

const OPTIONS: Array<{ key: EmailCategory; label: string; hint: string; hostOnly?: boolean }> = [
  { key: "updates", label: "Updates on my requests", hint: "When a host accepts or declines you, a place opens up, or a gathering is cancelled." },
  { key: "reminders", label: "Reminders", hint: "The evening before and the morning of a gathering, and a feedback request after." },
  { key: "hostAlerts", label: "Host alerts", hint: "New requests, guests who can't make it, a full gathering, and a summary the day before.", hostOnly: true },
];

/** Confirming the address and choosing which emails to get. Shown only when the site sends email. */
export default function EmailSettings() {
  const { profile, reload, showError } = useLive();
  const [prefs, setPrefs] = useState<EmailPrefs>(profile?.emailPrefs || DEFAULT_EMAIL_PREFS);
  const [saving, setSaving] = useState<EmailCategory | null>(null);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState("");
  if (!profile?.emailDelivery || !profile.email) return null;

  const resend = async () => {
    setSending(true);
    setStatus("");
    try {
      await livePost("/users/me/email-verification", {});
      setStatus(`We sent a new link to ${profile.email}.`);
    } catch (error) { showError(error); } finally { setSending(false); }
  };

  const toggle = async (key: EmailCategory, value: boolean) => {
    setPrefs((current) => ({ ...current, [key]: value }));
    setSaving(key);
    setStatus("");
    try {
      await liveRequest("/users/me", { method: "PATCH", body: JSON.stringify({ emailPrefs: { [key]: value } }) });
      setStatus("Email settings saved.");
      await reload();
    } catch (error) {
      setPrefs((current) => ({ ...current, [key]: !value }));
      showError(error);
    } finally { setSaving(null); }
  };

  return <section className="live-email-settings" aria-labelledby="email-settings-heading">
    <h2 id="email-settings-heading">Email</h2>
    {profile.emailVerified
      ? <p className="live-email-status" data-confirmed><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg><span><strong>{profile.email}</strong> is confirmed.</span></p>
      : <div className="live-email-status">
        <p><strong>Confirm your email to get updates.</strong> We sent a link to {profile.email}. It works for 3 days.</p>
        <button type="button" className="secondary" onClick={() => void resend()} disabled={sending} aria-busy={sending || undefined}>{sending ? "Sending…" : "Send a new link"}</button>
      </div>}
    <fieldset className="live-choice-group">
      <legend>Email me about</legend>
      {OPTIONS.filter((option) => !option.hostOnly || profile.hostVerified).map((option) =>
        <label key={option.key} className="live-choice live-choice--described">
          <input type="checkbox" checked={prefs[option.key]} disabled={saving === option.key} onChange={(e) => void toggle(option.key, e.target.checked)} />
          <span><strong>{option.label}</strong><span className="live-hint">{option.hint}</span></span>
        </label>)}
      <p className="live-hint">Whatever you choose, updates also appear under the bell in Mehfil.</p>
    </fieldset>
    <p className="live-email-saved" role="status">{status}</p>
  </section>;
}

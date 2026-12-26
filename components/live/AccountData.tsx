"use client";

import { useState } from "react";
import { apiUrl, liveAuth, livePost } from "@/lib/api/live";
import { clearOfflineData } from "@/lib/offline";
import { disablePush } from "@/lib/push-client";
import { downloadFile } from "./ShareCard";
import { useLive } from "./LiveContext";

/** Downloading a copy of your data, and deleting your account. */
export default function AccountData() {
  const { profile, state, userId, today, nowTime, busy, setBusy, showError, setNotice, clearPrivateData, go } = useLive();
  const [downloading, setDownloading] = useState(false);
  const [confirm, setConfirm] = useState("");
  if (!profile) return null;

  const hosting = state.events.filter((e) => e.host === userId && e.status !== "cancelled" && (e.date > today || (e.date === today && e.time > nowTime)));
  const places = state.requests.filter((r) => r.user === userId && ["pending", "approved", "waitlisted"].includes(r.status));

  const download = async () => {
    setDownloading(true);
    try {
      const { data: { session } } = await liveAuth().auth.getSession();
      const response = await fetch(apiUrl("/users/me/export"), { headers: session ? { Authorization: `Bearer ${session.access_token}` } : {}, cache: "no-store" });
      if (!response.ok) throw new Error("Your data couldn't be prepared. Try again in a minute.");
      const name = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") || "")?.[1] || "mehfil-data.json";
      downloadFile(new File([await response.blob()], name, { type: "application/json" }));
      setNotice("Your data was downloaded.");
    } catch (error) { showError(error); } finally { setDownloading(false); }
  };

  const remove = async () => {
    setBusy(true);
    try {
      // Stop this phone's notifications while still signed in.
      await disablePush();
      await livePost("/users/me/delete", { confirm: "DELETE" });
      await liveAuth().auth.signOut({ scope: "local" }).catch(() => undefined);
      clearOfflineData();
      clearPrivateData();
      go("discover", "", "", true);
      setNotice("Your account has been deleted. Thank you for being part of Mehfil.");
    } catch (error) { showError(error); } finally { setBusy(false); }
  };

  return <section className="live-account-data" aria-labelledby="account-data-heading">
    <h2 id="account-data-heading">Your data</h2>
    <p className="live-hint">A copy of everything Mehfil holds about your account: your profile, requests, gatherings, messages, reviews, reports and notifications.</p>
    <button type="button" className="secondary" disabled={downloading} aria-busy={downloading || undefined} onClick={() => void download()}>{downloading ? "Preparing…" : "Download my data"}</button>

    <details className="live-delete-account">
      <summary>Delete my account</summary>
      <div>
        <p><strong>This can&apos;t be undone.</strong> Download your data first if you&apos;d like a copy.</p>
        <ul>
          <li>Your profile, photo, requests, messages, reviews and notifications are deleted, and you&apos;re signed out everywhere.</li>
          {hosting.length > 0 && <li>Your {hosting.length === 1 ? "upcoming gathering" : `${hosting.length} upcoming gatherings`} ({hosting.map((e) => e.title).join(", ")}) will be cancelled, and guests will be told.</li>}
          {places.length > 0 && <li>{places.length === 1 ? "Your place or request" : `Your ${places.length} places and requests`} will be given up, so the next person on each waitlist moves up.</li>}
          <li>Safety reports are kept without your name, as our privacy notice explains.</li>
          {profile.hostVerified && <li>We keep only a one-way code from your DigiLocker check, for 180 days, so the same Aadhaar can&apos;t verify a new host account straight away. Never your Aadhaar number.</li>}
        </ul>
        <label>Type DELETE to confirm <input value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} /></label>
        <button type="button" className="primary live-danger-fill" disabled={busy || confirm.trim() !== "DELETE"} onClick={() => void remove()}>Delete my account</button>
      </div>
    </details>
  </section>;
}

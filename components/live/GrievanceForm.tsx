"use client";

import { useEffect, useState } from "react";

export default function GrievanceForm() {
  const [source, setSource] = useState("");
  const [kind, setKind] = useState("safety");
  const [reference, setReference] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { const linked = new URLSearchParams(window.location.search).get("source") || ""; setSource(linked); if (linked) setKind("removal"); }, []);
  return <section className="live-panel">
    <h1>Report a concern or request removal</h1>
    <p>Use this form for safety issues, content concerns, privacy requests, or to ask that content be removed. For immediate danger, contact local emergency services.</p>
    {reference ? <div className="live-next-step" role="status"><strong>Report received.</strong><p>Reference: {reference}</p><p>Keep this reference for follow-up. We will review the report and contact you at the email you provided.</p></div> : <form onSubmit={async (event) => {
      event.preventDefault(); setBusy(true); setError("");
      try {
        const data = Object.fromEntries(new FormData(event.currentTarget));
        const response = await fetch("/api/v1/grievances/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error(result.error || "Could not submit the report");
        setReference(result.data.id);
      } catch (caught) { setError((caught as Error).message); }
      finally { setBusy(false); }
    }}>
      <label>Your name <input name="name" required maxLength={100} /></label>
      <label>Email for follow-up <input name="email" type="email" required maxLength={160} /></label>
      <label>Concern type <select name="kind" value={kind} onChange={(event) => setKind(event.target.value)}><option value="safety">Safety</option><option value="content">Content</option><option value="privacy">Privacy</option><option value="urgent_privacy">Intimate imagery or impersonation</option><option value="removal">Content removal</option><option value="other">Other</option></select></label>
      <label>Page or post link (optional) <input name="source" type="url" value={source} maxLength={500} onChange={(event) => setSource(event.target.value)} /></label>
      <label>What happened? <span className="live-hint">At least 30 characters. Include dates, names or links that help us look into it.</span><textarea name="details" required minLength={30} maxLength={4000} /></label>
      <label className="live-honeypot" aria-hidden="true">Website <input name="website" tabIndex={-1} autoComplete="off" /></label>
      {error && <p className="live-field-error" id="grievance-error" role="alert"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5h.01" /></svg>{error}</p>}
      <button className="primary" disabled={busy} aria-busy={busy || undefined} aria-describedby={error ? "grievance-error" : undefined}>{busy ? "Sending…" : "Submit report"}</button>
    </form>}
  </section>;
}

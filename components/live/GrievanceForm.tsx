"use client";

import { useEffect, useRef, useState } from "react";

const KINDS = [
  ["safety", "Someone's safety"], ["content", "Something posted on Mehfil"], ["privacy", "My privacy or data"],
  ["urgent_privacy", "Intimate images or impersonation"], ["removal", "Asking for something to be removed"], ["other", "Something else"],
] as const;
const SHORTEST = 30;

type Field = "name" | "email" | "source" | "details";

/** What still needs fixing, in the order the fields appear. The server checks the same things. */
function check(form: Record<string, string>): Partial<Record<Field, string>> {
  const problems: Partial<Record<Field, string>> = {};
  if (!form.name.trim()) problems.name = "Add your name.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) problems.email = form.email.trim() ? "Check the email address. It should look like name@example.com." : "Add an email so we can reply.";
  if (form.source.trim() && !/^https?:\/\/\S+$/.test(form.source.trim())) problems.source = "Paste the whole link, starting with https://";
  const left = SHORTEST - form.details.trim().length;
  if (left > 0) problems.details = left === SHORTEST ? "Tell us what happened." : `Add a little more, at least ${left} more ${left === 1 ? "character" : "characters"}.`;
  return problems;
}

export default function GrievanceForm() {
  const [source, setSource] = useState("");
  const [kind, setKind] = useState("safety");
  const [reference, setReference] = useState("");
  const [problems, setProblems] = useState<Partial<Record<Field, string>>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const done = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const linked = new URLSearchParams(window.location.search).get("source") || "";
    setSource(linked);
    if (linked) setKind("removal");
  }, []);
  useEffect(() => { if (reference) { window.scrollTo({ top: 0 }); done.current?.focus({ preventScroll: true }); } }, [reference]);

  if (reference) return <div className="pg-done" role="status">
    <h1 ref={done} tabIndex={-1}>We&apos;ve got your report</h1>
    <p>We&apos;ll look into it and reply to the email you gave us.</p>
    <p className="pg-ref"><span>Keep this reference</span><strong>{reference}</strong></p>
    <a className="mf-btn mf-btn--quiet" href="/">Back to Mehfil</a>
  </div>;

  const field = (name: Field) => ({
    id: `report-${name}`, name, className: "mf-input", "aria-invalid": problems[name] ? true : undefined,
    "aria-describedby": [name === "details" && "report-details-hint", problems[name] && `report-${name}-error`].filter(Boolean).join(" ") || undefined,
    onInput: () => { if (problems[name]) setProblems(({ [name]: _fixed, ...rest }) => rest); },
  });
  const problem = (name: Field) => problems[name] && <p className="mf-error" id={`report-${name}-error`}>{problems[name]}</p>;

  return <>
    <header className="pg-head">
      <h1>Report a concern</h1>
      <p>For safety, privacy, or something that shouldn&apos;t be on Mehfil. You don&apos;t need an account.</p>
    </header>
    <p className="pg-urgent">Is someone in danger right now? <a href="tel:112">Call 112</a> first.</p>
    <form className="pg-form" noValidate onSubmit={async (event) => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
      const found = check(data);
      setProblems(found);
      setError("");
      const first = Object.keys(found)[0];
      if (first) { document.getElementById(`report-${first}`)?.focus(); return; }
      setBusy(true);
      try {
        const response = await fetch("/api/v1/grievances/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
        const result = await response.json().catch(() => ({}));
        if (response.ok && result.success) setReference(result.data.id || "Received");
        // Limits and field problems come back in plain words; anything else is ours to explain.
        else setError(response.status < 500 && result.error ? `${String(result.error).replace(/\.?$/, ".")}` : "Your report didn't send. What you wrote is still here, so try again in a moment.");
      } catch { setError("You seem to be offline. What you wrote is still here, so try again when you're connected."); }
      finally { setBusy(false); }
    }}>
      <div className="mf-group">
        <label className="mf-field" htmlFor="report-kind">What is it about?</label>
        <select id="report-kind" className="mf-input" name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
      </div>
      <div className="mf-group">
        <label className="mf-field" htmlFor="report-details">What happened?</label>
        <p className="mf-hint" id="report-details-hint">Dates, names and links help us look into it.</p>
        <textarea {...field("details")} rows={6} maxLength={4000} />
        {problem("details")}
      </div>
      <div className="mf-group">
        <label className="mf-field" htmlFor="report-source">Link to the page (optional)</label>
        <input {...field("source")} type="url" inputMode="url" value={source} maxLength={500} onChange={(e) => setSource(e.target.value)} />
        {problem("source")}
      </div>
      <div className="pg-pair">
        <div className="mf-group">
          <label className="mf-field" htmlFor="report-name">Your name</label>
          <input {...field("name")} autoComplete="name" maxLength={100} />
          {problem("name")}
        </div>
        <div className="mf-group">
          <label className="mf-field" htmlFor="report-email">Email for our reply</label>
          <input {...field("email")} type="email" inputMode="email" autoComplete="email" maxLength={160} />
          {problem("email")}
        </div>
      </div>
      <label className="live-honeypot" aria-hidden="true">Website <input name="website" tabIndex={-1} autoComplete="off" /></label>
      {error && <p className="mf-error" role="alert">{error}</p>}
      <button className="mf-btn" disabled={busy} aria-busy={busy || undefined}>{busy ? "Sending" : "Send report"}</button>
    </form>
  </>;
}

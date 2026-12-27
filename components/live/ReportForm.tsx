"use client";

import { useId, useState } from "react";

type Props = { hint: string; onSend: (reason: string) => Promise<boolean>; onCancel?: () => void };

/** A private report about a person or a gathering. Resolve false from `onSend` when it didn't go through; what they wrote stays. */
export default function ReportForm({ hint, onSend, onCancel }: Props) {
  const id = useId();
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  return <form className="pp-report" noValidate onSubmit={async (e) => {
    e.preventDefault();
    if (!reason.trim()) { setError("Tell us what happened first."); document.getElementById(id)?.focus(); return; }
    setSending(true);
    setError("");
    if (!await onSend(reason.trim())) { setError("Your report didn't send. What you wrote is still here, so try again in a moment."); setSending(false); }
  }}>
    <div className="mf-group">
      <label className="mf-field" htmlFor={id}>What happened?</label>
      <p className="mf-hint" id={`${id}-hint`}>{hint} If someone is in danger now, call <a href="tel:112">112</a>.</p>
      <textarea id={id} className="mf-input" rows={5} maxLength={2000} autoFocus={Boolean(onCancel)} value={reason} onChange={(e) => { setReason(e.target.value); setError(""); }}
        aria-invalid={error ? true : undefined} aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`} />
      {error && <p className="mf-error" id={`${id}-error`} role="alert">{error}</p>}
    </div>
    <div className="ca-buttons">
      <button className="mf-btn mf-btn--small mf-btn--strong" disabled={sending} aria-busy={sending || undefined}>{sending ? "Sending" : "Send report"}</button>
      {onCancel && <button type="button" className="mf-btn mf-btn--quiet mf-btn--small" disabled={sending} onClick={onCancel}>Cancel</button>}
    </div>
  </form>;
}

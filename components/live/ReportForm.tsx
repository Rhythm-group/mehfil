"use client";

import { useId, useState } from "react";
import { REPORT_REASONS, type Report, type ReportAbout, type ReportCategory } from "@/lib/report-reasons";

type Props = { about: ReportAbout; hint: string; onSend: (report: Report) => Promise<boolean>; onCancel?: () => void };

/** A private report about a person, a message or a gathering. Resolve false from `onSend` when it didn't go through; what they wrote stays. */
export default function ReportForm({ about, hint, onSend, onCancel }: Props) {
  const id = useId();
  const [category, setCategory] = useState<ReportCategory | "">("");
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<{ at: "category" | "reason" | "send"; text: string } | null>(null);
  const reasons = Object.entries(REPORT_REASONS[about]) as Array<[ReportCategory, string]>;
  const needsWords = category === "other";

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!category) { setError({ at: "category", text: "Choose what's wrong first." }); document.getElementById(`${id}-first`)?.focus(); return; }
    if (needsWords && !reason.trim()) { setError({ at: "reason", text: "Tell us what happened first." }); document.getElementById(id)?.focus(); return; }
    setSending(true);
    setError(null);
    if (!await onSend({ category, reason: reason.trim() })) {
      setError({ at: "send", text: "Your report didn't send. What you wrote is still here, so try again in a moment." });
      setSending(false);
    }
  };

  return <form className="pp-report" noValidate onSubmit={send}>
    <div className="mf-group" role="group" aria-labelledby={`${id}-reasons`} aria-describedby={`${id}-hint${error?.at === "category" ? ` ${id}-error` : ""}`}>
      <p className="mf-field" id={`${id}-reasons`}>What&apos;s wrong?</p>
      <div className="pp-reasons">
        {reasons.map(([key, label], i) => <button key={key} id={i ? undefined : `${id}-first`} type="button" className="mf-chip" autoFocus={Boolean(onCancel) && !i}
          aria-pressed={category === key} onClick={() => { setCategory(key); setError(null); }}>{label}</button>)}
      </div>
      {error?.at === "category" && <p className="mf-error" id={`${id}-error`} role="alert">{error.text}</p>}
      <p className="mf-hint" id={`${id}-hint`}>{hint} If someone is in danger now, call <a href="tel:112">112</a>.</p>
    </div>
    <div className="mf-group">
      <label className="mf-field" htmlFor={id}>What happened?{!needsWords && " (optional)"}</label>
      <textarea id={id} className="mf-input" rows={3} maxLength={2000} value={reason} onChange={(e) => { setReason(e.target.value); setError(null); }}
        aria-invalid={error?.at === "reason" ? true : undefined} aria-describedby={error?.at === "reason" ? `${id}-error` : undefined} />
      {error?.at === "reason" && <p className="mf-error" id={`${id}-error`} role="alert">{error.text}</p>}
    </div>
    {error?.at === "send" && <p className="mf-error" role="alert">{error.text}</p>}
    <div className="ca-buttons">
      <button className="mf-btn mf-btn--small mf-btn--strong" disabled={sending} aria-busy={sending || undefined}>{sending ? "Sending" : "Send report"}</button>
      {onCancel && <button type="button" className="mf-btn mf-btn--quiet mf-btn--small" disabled={sending} onClick={onCancel}>Cancel</button>}
    </div>
  </form>;
}

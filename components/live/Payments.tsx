"use client";

import { useEffect, useId, useState } from "react";
import QRCode from "qrcode";
import type { Event, Payment, Request } from "@/types/domain";
import { livePost, liveRequest } from "@/lib/api/live";
import { LATE_PAYMENT_MINUTES, normaliseUpiId, normaliseUtr, upiPayLink, UPI_ID_PATTERN, UTR_PATTERN } from "@/lib/upi";
import { momentLabel as dueLabel } from "@/lib/formatters";
import { useLive } from "./LiveContext";

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

const firstName = (name?: string) => (name || "the host").split(" ")[0];

/** One line for lists: where a guest's payment stands. */
export function paymentSummary(payment: Payment, hostName?: string): string | null {
  switch (payment.status) {
    case "due": return `Pay ${rupees(payment.amount)}${payment.dueAt ? ` by ${dueLabel(payment.dueAt)}` : ""}`;
    case "sent": return `Payment sent · waiting for ${firstName(hostName)} to confirm`;
    case "received": return `Paid ${rupees(payment.amount)}`;
    case "pay-at-venue": return `Pay ${rupees(payment.amount)} at the venue`;
    case "refund_due": return `Refund of ${rupees(payment.amount)} owed by ${firstName(hostName)}`;
    case "refunded": return `Refunded ${rupees(payment.amount)}`;
    case "expired": return "Place released: payment wasn't made in time";
    default: return null;
  }
}

/** The guest's side: who to pay and how, then the UPI reference once they have. */
export function GuestPayment({ event, request }: { event: Event; request: Request }) {
  const payment = request.payment;
  const host = firstName(event.hostInfo?.name || payment?.payeeName);
  if (!payment || payment.status === "void") return null;
  const amount = rupees(payment.amount);
  const seats = request.seats === 2 && event.priceInr ? ` (${rupees(event.priceInr)} × 2 places)` : "";

  if (payment.status === "pay-at-venue") {
    return <div className="live-pay live-pay--quiet"><p><strong>Pay {amount}{seats} to {host} at the venue.</strong></p></div>;
  }
  if (payment.status === "received") {
    return <div className="live-pay live-pay--done" role="status"><p><Tick /> <strong>Paid {amount}.</strong> {host} confirmed your payment.</p></div>;
  }
  if (payment.status === "refund_due") {
    return <div className="live-pay live-pay--quiet"><p><strong>{host} owes you a refund of {amount}.</strong> They send it back to you by UPI; Mehfil can&apos;t send it for them. If it hasn&apos;t arrived in a few days, report a concern below.</p></div>;
  }
  if (payment.status === "refunded") {
    return <div className="live-pay live-pay--done"><p><Tick /> <strong>{host} has sent back your {amount}.</strong> Check your UPI app. If it isn&apos;t there, report a concern below.</p></div>;
  }
  if (payment.status === "expired") return <ReleasedPlace event={event} payment={payment} host={host} />;
  return <OwedPayment event={event} payment={payment} host={host} amount={amount} seats={seats} />;
}

function OwedPayment({ event, payment, host, amount, seats }: { event: Event; payment: Payment; host: string; amount: string; seats: string }) {
  const { busy, run } = useLive();
  const [qr, setQr] = useState("");
  const [touch, setTouch] = useState(false);
  const [editing, setEditing] = useState(payment.status === "due");
  const [copied, setCopied] = useState(false);
  const [ref, setRef] = useState("");
  const [error, setError] = useState("");
  const refId = useId();
  const link = payment.upiId ? upiPayLink({ upiId: payment.upiId, payeeName: payment.payeeName || host, amount: payment.amount, note: payment.code }) : "";

  useEffect(() => { setTouch(window.matchMedia("(pointer: coarse)").matches); }, []);
  useEffect(() => {
    if (!link) return;
    QRCode.toDataURL(link, { width: 360, margin: 1, errorCorrectionLevel: "M" }).then(setQr).catch(() => setQr(""));
  }, [link]);
  useEffect(() => { setEditing(payment.status === "due"); }, [payment.status]);

  const copy = () => {
    if (!payment.upiId) return;
    navigator.clipboard?.writeText(payment.upiId).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 2000); }).catch(() => {});
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const value = normaliseUtr(ref);
    if (!UTR_PATTERN.test(value)) { setError("The UPI reference is 12 digits. Find it in your UPI app's payment details (called UTR or UPI Ref No)."); return; }
    setError("");
    void run(() => livePost(`/events/${encodeURIComponent(event.id)}/payment`, { ref: value }), `Thanks. ${host} will confirm once they see it.`).then((done) => { if (done) setRef(""); });
  };

  const qrImage = qr && <img className="live-pay-qr" src={qr} width={180} height={180} alt={`UPI QR code to pay ${amount} to ${host}`} />;

  return <div className="live-pay" aria-labelledby={`${refId}-title`}>
    {payment.status === "sent" ? <>
      <h2 id={`${refId}-title`}>Payment sent · waiting for {host}</h2>
      <p>You paid {amount} with UPI reference <code className="live-pay-ref">{payment.ref?.replace(/(\d{4})(?=\d)/g, "$1 ")}</code>. {host} will confirm once they see it in their bank app.</p>
      {!editing && <button type="button" className="live-link-button" onClick={() => setEditing(true)}>Change the reference</button>}
    </> : <>
      <h2 id={`${refId}-title`}>Pay {amount} to {host} to keep your place</h2>
      <p>{amount}{seats} goes straight to {host} by UPI. {payment.dueAt
        ? <>Pay by <strong>{dueLabel(payment.dueAt)}</strong>, or your place is released for the next person.</>
        : <>Pay before the gathering starts.</>}</p>
      {payment.upiId ? <div className="live-pay-methods">
        {touch && <a className="primary live-pay-app" href={link}>Pay {amount} with a UPI app</a>}
        {!touch && qrImage && <div className="live-pay-qr-wrap">{qrImage}<span className="live-hint">Scan with any UPI app</span></div>}
        <p className="live-pay-upi"><span>UPI ID</span><code>{payment.upiId}</code>
          <button type="button" className="secondary" onClick={copy} aria-live="polite">{copied ? "Copied" : "Copy"}</button></p>
        <p className="live-hint">Add the note <strong>{payment.code}</strong> so {host} can match your payment. Your UPI app shows the name on {host}&apos;s bank account before you pay; check it&apos;s them.</p>
        {touch && qrImage && <details className="live-pay-more"><summary>Paying from another phone?</summary>{qrImage}</details>}
      </div> : <p className="live-hint">Ask {host} in the room for their UPI ID.</p>}
    </>}
    {editing && <form className="live-pay-form" onSubmit={submit} noValidate>
      <label htmlFor={refId}>{payment.status === "sent" ? "Correct UPI reference" : "Paid? Enter the 12-digit UPI reference"}</label>
      <span className="live-hint" id={`${refId}-hint`}>It&apos;s in your UPI app&apos;s payment details, called UTR or UPI Ref No.</span>
      <div className="live-pay-form-row">
        <input id={refId} inputMode="numeric" autoComplete="off" maxLength={16} placeholder="e.g. 4123 5678 9012" value={ref}
          onChange={(e) => setRef(e.target.value)} aria-invalid={error ? true : undefined} aria-describedby={`${refId}-hint${error ? ` ${refId}-error` : ""}`} />
        <button className="primary" disabled={busy} aria-busy={busy || undefined}>{payment.status === "sent" ? "Save" : "I've paid"}</button>
      </div>
      {error && <p className="live-field-error" id={`${refId}-error`} role="alert"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5h.01" /></svg>{error}</p>}
    </form>}
  </div>;
}

/**
 * A place released for non-payment. For 30 minutes after the deadline a guest who paid right at
 * the end can still give their reference: they get the place back if it's free, or a refund.
 */
function ReleasedPlace({ event, payment, host }: { event: Event; payment: Payment; host: string }) {
  const { busy, run } = useLive();
  const [ref, setRef] = useState("");
  const [error, setError] = useState("");
  const id = useId();
  const until = payment.dueAt ? new Date(Date.parse(payment.dueAt) + LATE_PAYMENT_MINUTES * 60_000) : null;
  const [open, setOpen] = useState(() => Boolean(until && until.getTime() > Date.now()));
  useEffect(() => {
    if (!until || !open) return;
    const timer = window.setTimeout(() => setOpen(false), Math.max(0, until.getTime() - Date.now()));
    return () => window.clearTimeout(timer);
  }, [until?.getTime(), open]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const value = normaliseUtr(ref);
    if (!UTR_PATTERN.test(value)) { setError("The UPI reference is 12 digits. Find it in your UPI app's payment details (called UTR or UPI Ref No)."); return; }
    setError("");
    void run(() => livePost<{ placeKept: boolean }>(`/events/${encodeURIComponent(event.id)}/payment`, { ref: value }),
      (r) => r.placeKept ? `Your place is back. ${host} will confirm the payment once they see it.` : `The place had already gone, so ${host} will refund you. We've told them.`);
  };

  return <div className="live-pay live-pay--quiet">
    <p><strong>Your place was released</strong> because payment wasn&apos;t made by the deadline.{!open && " You can ask again if there's room."}</p>
    {open && until && <form className="live-pay-form" onSubmit={submit} noValidate>
      <label htmlFor={id}>Paid just before the deadline? Enter the 12-digit UPI reference by {dueLabel(until.toISOString())}</label>
      <span className="live-hint" id={`${id}-hint`}>If your place is still free you get it back. If it has gone, {host} refunds you.</span>
      <div className="live-pay-form-row">
        <input id={id} inputMode="numeric" autoComplete="off" maxLength={16} placeholder="e.g. 4123 5678 9012" value={ref}
          onChange={(e) => setRef(e.target.value)} aria-invalid={error ? true : undefined} aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`} />
        <button className="primary" disabled={busy} aria-busy={busy || undefined}>I&apos;ve paid</button>
      </div>
      {error && <p className="live-field-error" id={`${id}-error`} role="alert"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5h.01" /></svg>{error}</p>}
    </form>}
  </div>;
}

/** A small banner pointing back to the payment card, for the pass, plans and the room. */
export function PaymentNudge({ request, onOpen, hostName }: { request: Request; onOpen: () => void; hostName?: string }) {
  const payment = request.payment;
  if (!payment || request.status !== "approved" || !["due", "sent"].includes(payment.status)) return null;
  const text = paymentSummary(payment, hostName);
  return <p className="live-pay-nudge" data-state={payment.status}>
    <span>{payment.status === "due" ? <strong>{text}</strong> : text}{payment.status === "due" ? " to keep your place." : "."}</span>
    {payment.status === "due" && <button type="button" className="secondary" onClick={onOpen}>Pay now</button>}
  </p>;
}

/** The host's side, on each confirmed guest: where their payment stands and what to do about it. */
export function HostPayment({ request }: { request: Request }) {
  const { busy, run } = useLive();
  const payment = request.payment;
  if (!payment || payment.status === "void") return null;
  const name = (request.guestName || "this guest").split(" ")[0];
  const amount = rupees(payment.amount);
  const settle = (action: "received" | "not_received" | "refunded", message: string) =>
    run(() => livePost(`/requests/${encodeURIComponent(request.id)}/payment`, { action }), message);

  const chip = {
    due: `${amount} due${payment.dueAt ? ` by ${dueLabel(payment.dueAt)}` : ""}`,
    sent: `${amount} sent · check your bank`,
    received: `Paid ${amount}`,
    "pay-at-venue": `${amount} at the venue`,
    refund_due: `Refund ${amount} owed`,
    refunded: `Refunded ${amount}`,
    expired: "Released: not paid",
    void: "",
  }[payment.status];

  return <div className="live-host-pay" data-state={payment.status}>
    <span className={`live-chip${payment.status === "sent" || payment.status === "refund_due" ? " live-chip--attention" : ""}`}>
      {payment.status === "received" || payment.status === "refunded" ? <><Tick /> {chip}</> : chip}
    </span>
    {payment.status === "sent" && <span className="live-request-meta">UPI ref <code>{payment.ref}</code> · note {payment.code}</span>}
    {payment.status === "due" && <span className="live-request-meta">Note to look for: {payment.code}</span>}
    {payment.status === "refund_due" && <span className="live-request-meta">Send {amount} back to {name} by UPI, then mark it refunded.</span>}
    <span className="live-host-pay-actions">
      {payment.status === "sent" && <>
        <button type="button" className="secondary" disabled={busy} aria-label={`Received ${name}'s payment`} onClick={() => void settle("received", `Marked ${name}'s payment as received.`)}>Received</button>
        <button type="button" className="live-link-button" disabled={busy} aria-label={`Not received: ${name}'s payment`} onClick={() => {
          if (window.confirm(`Tell ${name} the payment hasn't arrived? They get 12 more hours to pay before their place is released.`)) void settle("not_received", `${name} has been told the payment hasn't arrived.`);
        }}>Not received</button>
      </>}
      {(payment.status === "due" || payment.status === "pay-at-venue") && request.status === "approved" && <button type="button" className="live-link-button" disabled={busy} aria-label={`Mark ${name} paid (cash or other)`}
        onClick={() => void settle("received", `Marked ${name} as paid.`)}>Mark paid (cash or other)</button>}
      {payment.status === "refund_due" && <button type="button" className="secondary" disabled={busy} aria-label={`Mark refunded: ${name}`}
        onClick={() => { if (window.confirm(`Have you sent ${amount} back to ${name}?`)) void settle("refunded", `Marked ${name}'s refund as sent.`); }}>Mark refunded</button>}
    </span>
  </div>;
}

/** The UPI ID guests pay. In Host studio and when pricing a gathering. */
export function UpiSettings({ onSaved, intro }: { onSaved?: (upiId: string) => void; intro?: string }) {
  const { showError, setNotice } = useLive();
  const [saved, setSaved] = useState<string | null>(null);
  const [value, setValue] = useState("");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const id = useId();

  useEffect(() => {
    liveRequest<{ upiId: string }>("/host/payment").then((r) => { setSaved(r.upiId); setValue(r.upiId); setEditing(!r.upiId); onSaved?.(r.upiId); })
      .catch(() => setSaved(""));
  }, []);

  const save = async () => {
    const upiId = normaliseUpiId(value);
    if (!UPI_ID_PATTERN.test(upiId)) { setError("Enter a UPI ID like yourname@okhdfc. It's in your UPI app under your profile."); return; }
    setError(""); setSaving(true);
    try {
      const r = await liveRequest<{ upiId: string }>("/host/payment", { method: "PUT", body: JSON.stringify({ upiId }) });
      setSaved(r.upiId); setEditing(false); onSaved?.(r.upiId); setNotice("UPI ID saved. Guests at priced gatherings pay you here.");
    } catch (e) { showError(e); } finally { setSaving(false); }
  };

  if (saved === null) return <p className="live-hint">Loading payment details…</p>;
  return <div className="live-upi-settings">
    {intro && <p className="live-hint">{intro}</p>}
    {!editing && saved ? <p className="live-pay-upi"><span>Guests pay</span><code>{saved}</code>
      <button type="button" className="secondary" onClick={() => setEditing(true)}>Change</button></p>
      : <div className="live-pay-form">
        <label htmlFor={id}>Your UPI ID</label>
        <span className="live-hint" id={`${id}-hint`}>Only guests with a confirmed place see it, so they can pay you.</span>
        <div className="live-pay-form-row">
          <input id={id} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="yourname@okhdfc" value={value}
            onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void save(); } }}
            aria-invalid={error ? true : undefined} aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`} />
          <button type="button" className="primary" disabled={saving} aria-busy={saving || undefined} onClick={() => void save()}>{saving ? "Saving…" : "Save"}</button>
          {saved && <button type="button" className="secondary" onClick={() => { setValue(saved); setEditing(false); setError(""); }}>Cancel</button>}
        </div>
        {error && <p className="live-field-error" id={`${id}-error`} role="alert"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5h.01" /></svg>{error}</p>}
      </div>}
  </div>;
}

function Tick() {
  return <svg className="live-pay-tick" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
}

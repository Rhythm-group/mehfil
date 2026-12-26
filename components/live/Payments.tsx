"use client";

import { useEffect, useState } from "react";
import type { Event, Payment, Request } from "@/types/domain";
import { livePost, liveRequest } from "@/lib/api/live";
import { momentLabel as dueLabel } from "@/lib/formatters";
import { useLive } from "./LiveContext";

const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const fromPaise = (p?: number) => (p ?? 0) / 100;
const firstName = (name?: string) => (name || "the host").split(" ")[0];

/** What the guest pays online now: the link's total once it exists, otherwise the estimate. */
function totals(payment: Payment) {
  const online = payment.online ?? payment.amount;
  const fee = fromPaise(payment.feePaise);
  const total = payment.chargePaise ? fromPaise(payment.chargePaise) : online + fee;
  return { online, fee, total, rest: Math.max(payment.amount - online, 0) };
}

/** One line for lists: where a guest's payment stands. */
export function paymentSummary(payment: Payment, hostName?: string): string | null {
  const { online, total, rest } = totals(payment);
  switch (payment.status) {
    case "due": return `Pay ${rupees(total)} online${payment.dueAt ? ` by ${dueLabel(payment.dueAt)}` : ""}${payment.deposit ? ` (${rupees(rest)} at the venue)` : ""}`;
    case "received": return payment.method === "cash" ? `Paid ${rupees(payment.amount)}` : `Paid ${rupees(online)} online${payment.deposit ? `, ${rupees(rest)} at the venue` : ""}`;
    case "pay-at-venue": return `Pay ${rupees(payment.amount)} at the venue`;
    case "refund_due": case "refund_pending": return `Refund of ${rupees(fromPaise(payment.refundPaise) || online)} on its way`;
    case "refunded": return `Refunded ${rupees(fromPaise(payment.refundPaise) || online)}`;
    case "refund_failed": return `Refund owed by ${firstName(hostName)}`;
    case "expired": return "Place released: payment wasn't made in time";
    default: return null;
  }
}

/** The guest's side: pay online through Razorpay, or what happened to their payment. */
export function GuestPayment({ event, request }: { event: Event; request: Request }) {
  const payment = request.payment;
  const host = firstName(event.hostInfo?.name);
  if (!payment || payment.status === "void") return null;
  const { online, rest } = totals(payment);
  const refund = fromPaise(payment.refundPaise) || online;

  if (payment.status === "due" && request.status === "approved") return <PayOnline event={event} payment={payment} host={host} />;
  if (payment.status === "pay-at-venue") {
    return <div className="live-pay live-pay--quiet"><p><strong>Pay {rupees(payment.amount)} to {host} at the venue.</strong></p></div>;
  }
  if (payment.status === "received") {
    return <div className="live-pay live-pay--done" role="status"><p><Tick /> {payment.method === "cash"
      ? <><strong>Paid {rupees(payment.amount)}.</strong> {host} marked your payment as received.</>
      : <><strong>Paid {rupees(online)} online.</strong> Verified by Razorpay.{payment.deposit && <> Bring {rupees(rest)} for {host} at the venue.</>}</>}</p></div>;
  }
  if (payment.status === "refund_due" || payment.status === "refund_pending") {
    return <div className="live-pay live-pay--quiet"><p><strong>Your refund of {rupees(refund)} is on its way.</strong> Razorpay sends it back to the account you paid from; it usually arrives within 5–7 working days.</p></div>;
  }
  if (payment.status === "refunded") {
    return <div className="live-pay live-pay--done"><p><Tick /> <strong>Refunded {rupees(refund)}.</strong> It goes back to the account you paid from, usually within 5–7 working days.</p></div>;
  }
  if (payment.status === "refund_failed") {
    return <div className="live-pay live-pay--quiet"><p><strong>Your refund of {rupees(refund)} couldn&apos;t be sent automatically.</strong> {host} has been asked to send it back to you directly. If it hasn&apos;t arrived in a few days, report a concern below.</p></div>;
  }
  if (payment.status === "expired") {
    return <div className="live-pay live-pay--quiet"><p><strong>Your place was released</strong> because payment wasn&apos;t made in time. If a payment went through anyway, you get the place back if it&apos;s still free, or a full refund automatically.</p></div>;
  }
  return null;
}

function PayOnline({ event, payment, host }: { event: Event; payment: Payment; host: string }) {
  const { busy, setBusy, showError, reload } = useLive();
  const { online, fee, total, rest } = totals(payment);
  // Back from Razorpay (?payment=done): the webhook usually lands within seconds, so check a few times.
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("payment") !== "done") return;
    setConfirming(true);
    let tries = 0;
    const timer = window.setInterval(() => { tries++; void reload().catch(() => undefined); if (tries >= 6) { window.clearInterval(timer); setConfirming(false); } }, 3000);
    return () => window.clearInterval(timer);
  }, [reload]);

  const pay = async () => {
    setBusy(true);
    try {
      const { url } = await livePost<{ url: string }>(`/events/${encodeURIComponent(event.id)}/checkout`, {});
      window.location.assign(url);
    } catch (error) { showError(error); setBusy(false); }
  };

  return <div className="live-pay" aria-labelledby={`pay-${event.id}`}>
    <h2 id={`pay-${event.id}`}>{payment.deposit ? `Pay ${rupees(total)} now to confirm your place` : `Pay ${rupees(total)} to confirm your place`}</h2>
    {confirming
      ? <p role="status">Checking your payment with Razorpay…</p>
      : <p>{payment.dueAt ? <>Pay by <strong>{dueLabel(payment.dueAt)}</strong>, or your place goes to the next person.</> : <>Pay before the gathering starts.</>}</p>}
    <dl className="live-pay-breakdown">
      <div><dt>{payment.deposit ? `Half of ${rupees(payment.amount)}, to ${host}` : `Your place, to ${host}`}</dt><dd>{rupees(online)}</dd></div>
      <div><dt>Payment fee{payment.chargePaise === undefined ? " (about)" : ""}</dt><dd>{rupees(fee)}</dd></div>
      <div className="live-pay-total"><dt>Total now</dt><dd>{rupees(total)}</dd></div>
      {payment.deposit && <div><dt>At the venue</dt><dd>{rupees(rest)}</dd></div>}
    </dl>
    <button type="button" className="primary live-pay-app" disabled={busy || confirming} aria-busy={busy || undefined} onClick={() => void pay()}>
      {busy ? "Opening Razorpay…" : `Pay ${rupees(total)}`}
    </button>
    <p className="live-hint">Secure payment by Razorpay with UPI, cards or netbanking. The money goes straight to {host}; Mehfil never holds it. Leave more than 24 hours before and {rupees(online)} comes back automatically.</p>
  </div>;
}

/** A small banner pointing back to the payment card, for the pass, plans and the room. */
export function PaymentNudge({ request, onOpen, hostName }: { request: Request; onOpen: () => void; hostName?: string }) {
  const payment = request.payment;
  if (!payment || request.status !== "approved" || payment.status !== "due") return null;
  return <p className="live-pay-nudge" data-state="due">
    <span><strong>{paymentSummary(payment, hostName)}</strong> to keep your place.</span>
    <button type="button" className="secondary" onClick={onOpen}>Pay now</button>
  </p>;
}

/** The host's side, on each guest: where their payment stands and what (if anything) to do. */
export function HostPayment({ request }: { request: Request }) {
  const { busy, run } = useLive();
  const payment = request.payment;
  if (!payment || payment.status === "void") return null;
  const name = (request.guestName || "this guest").split(" ")[0];
  const { online, rest } = totals(payment);
  const refund = fromPaise(payment.refundPaise) || (payment.method === "cash" ? payment.amount : online);
  const settle = (action: "received" | "refunded", message: string) =>
    run(() => livePost(`/requests/${encodeURIComponent(request.id)}/payment`, { action }), message);
  const cashRefund = payment.status === "refund_due" && payment.method === "cash";

  const chip: Record<Payment["status"], string> = {
    due: `${rupees(online)} due online${payment.dueAt ? ` by ${dueLabel(payment.dueAt)}` : ""}`,
    received: payment.method === "cash" ? `Paid ${rupees(payment.amount)} at the venue` : `Paid ${rupees(online)} online`,
    "pay-at-venue": `${rupees(payment.amount)} at the venue`,
    refund_due: cashRefund ? `Refund ${rupees(refund)} owed` : `Refunding ${rupees(refund)}`,
    refund_pending: `Refunding ${rupees(refund)}`,
    refunded: `Refunded ${rupees(refund)}`,
    refund_failed: `Refund ${rupees(refund)} failed`,
    expired: "Released: not paid",
    void: "",
  };
  const attention = payment.status === "refund_failed" || cashRefund;
  const done = payment.status === "received" || payment.status === "refunded";

  return <div className="live-host-pay" data-state={payment.status}>
    <span className={`live-chip${attention ? " live-chip--attention" : ""}`}>{done ? <><Tick /> {chip[payment.status]}</> : chip[payment.status]}</span>
    {payment.status === "received" && payment.deposit && <span className="live-request-meta">{rupees(rest)} to collect at the venue</span>}
    {payment.status === "received" && payment.method === "online" && <span className="live-request-meta">Verified by Razorpay · reaches your bank in about 2 working days</span>}
    {(payment.status === "refund_due" || payment.status === "refund_pending") && !cashRefund && <span className="live-request-meta">Razorpay is sending it back from your account</span>}
    {cashRefund && <span className="live-request-meta">Send {rupees(refund)} back to {name}, then mark it refunded.</span>}
    {payment.status === "refund_failed" && <span className="live-request-meta">Razorpay couldn&apos;t refund it (often a low balance). Send {rupees(refund)} back to {name} yourself, then mark it refunded.</span>}
    <span className="live-host-pay-actions">
      {(payment.status === "due" || payment.status === "pay-at-venue") && request.status === "approved" && <button type="button" className="live-link-button" disabled={busy}
        aria-label={`Mark ${name} paid at the venue`} onClick={() => void settle("received", `Marked ${name} as paid.`)}>Mark paid at the venue</button>}
      {attention && <button type="button" className="secondary" disabled={busy}
        aria-label={`Mark refunded: ${name}`} onClick={() => { if (window.confirm(`Have you sent ${rupees(refund)} back to ${name}?`)) void settle("refunded", `Marked ${name}'s refund as sent.`); }}>Mark refunded</button>}
    </span>
  </div>;
}

type GatewayStatus = { available: boolean; connected: boolean; account: string | null; mode: "test" | "live" | null };

/** Connecting the host's Razorpay account, in Host studio and when pricing a gathering. */
export function GatewaySettings({ onStatus, intro }: { onStatus?: (connected: boolean) => void; intro?: string }) {
  const { showError, setNotice } = useLive();
  const [status, setStatus] = useState<GatewayStatus | null>(null);
  const [working, setWorking] = useState(false);

  useEffect(() => {
    liveRequest<GatewayStatus>("/host/payments").then((s) => { setStatus(s); onStatus?.(s.connected); })
      .catch(() => { setStatus({ available: false, connected: false, account: null, mode: null }); onStatus?.(false); });
  }, []);

  const connect = async () => {
    setWorking(true);
    try {
      const { url } = await livePost<{ url: string }>("/host/payments/connect", {});
      window.location.assign(url);
    } catch (error) { showError(error); setWorking(false); }
  };
  const disconnect = async () => {
    if (!window.confirm("Disconnect Razorpay? New guests will pay you at the venue instead.")) return;
    setWorking(true);
    try {
      await livePost("/host/payments/disconnect", {});
      setStatus((s) => s && { ...s, connected: false, account: null }); onStatus?.(false);
      setNotice("Razorpay disconnected. New guests pay at the venue.");
    } catch (error) { showError(error); } finally { setWorking(false); }
  };

  if (!status) return <p className="live-hint">Checking online payments…</p>;
  return <div className="live-upi-settings">
    {intro && <p className="live-hint">{intro}</p>}
    {!status.available ? <p className="live-hint">Online payments aren&apos;t available yet. Guests can pay you at the venue.</p>
      : status.connected ? <p className="live-pay-upi"><span><Tick /> Razorpay connected</span><code>{status.account}</code>{status.mode === "test" && <span>Test mode</span>}
        <button type="button" className="secondary" disabled={working} onClick={() => void disconnect()}>Disconnect</button></p>
      : <div className="live-pay-form">
        <p>Connect your Razorpay account to take payments online. Guests pay straight into your account (it reaches your bank in about 2 working days); Mehfil never holds the money. New to Razorpay? Signing up takes a few minutes with your PAN and bank details.</p>
        <div className="live-pay-form-row"><button type="button" className="primary" disabled={working} aria-busy={working || undefined} onClick={() => void connect()}>{working ? "Opening Razorpay…" : "Connect Razorpay"}</button></div>
      </div>}
  </div>;
}

function Tick() {
  return <svg className="live-pay-tick" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
}

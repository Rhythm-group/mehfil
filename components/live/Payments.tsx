"use client";

import { useEffect, useState } from "react";
import type { Event, Payment, Request } from "@/types/domain";
import { livePost, liveRequest } from "@/lib/api/live";
import { inOurWords } from "@/lib/hosting";
import { momentLabel as dueLabel, rupees } from "@/lib/formatters";
import { Icon } from "./Art";
import ConfirmAction from "./ConfirmAction";
import { useLive } from "./LiveContext";
import { useReturned } from "./useReturned";

const fromPaise = (p?: number) => (p ?? 0) / 100;
const firstName = (name?: string) => (name || "The host").split(" ")[0];

/** What the guest pays online now: the link's total once it exists, otherwise the estimate. */
function totals(payment: Payment) {
  const online = payment.online ?? payment.amount;
  const fee = fromPaise(payment.feePaise);
  const total = payment.chargePaise ? fromPaise(payment.chargePaise) : online + fee;
  return { online, fee, total, rest: Math.max(payment.amount - online, 0) };
}

/** What comes back to the guest. Cash was paid for the whole place; online, only what was paid online. */
const refundOf = (payment: Payment) => fromPaise(payment.refundPaise) || (payment.method === "cash" ? payment.amount : payment.online ?? payment.amount);

/** One line for lists: where a guest's payment stands. */
export function paymentSummary(payment: Payment, hostName?: string): string | null {
  const { online, total, rest } = totals(payment);
  switch (payment.status) {
    case "due": return `Pay ${rupees(total)} online${payment.dueAt ? ` by ${dueLabel(payment.dueAt)}` : ""}${payment.deposit ? ` (${rupees(rest)} at the venue)` : ""}`;
    case "received": return payment.method === "cash" ? `Paid ${rupees(payment.amount)}` : `Paid ${rupees(online)} online${payment.deposit ? `, ${rupees(rest)} at the venue` : ""}`;
    case "pay-at-venue": return `Pay ${rupees(payment.amount)} at the venue`;
    case "refund_due": case "refund_pending": return payment.method === "cash" ? `${firstName(hostName)} owes you ${rupees(refundOf(payment))}` : `Refund of ${rupees(refundOf(payment))} on its way`;
    case "refunded": return `Refunded ${rupees(refundOf(payment))}`;
    case "refund_failed": return `${firstName(hostName)} owes you ${rupees(refundOf(payment))}`;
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
  const refund = refundOf(payment);

  if (payment.status === "due" && request.status === "approved") return <PayOnline event={event} payment={payment} host={host} />;
  if (payment.status === "pay-at-venue") {
    return <div className="gp"><p><strong>Pay {rupees(payment.amount)} to {host} at the venue.</strong></p></div>;
  }
  if (payment.status === "received") {
    return <div className="gp" role="status"><p><Tick /> {payment.method === "cash"
      ? <><strong>Paid {rupees(payment.amount)}.</strong> {host} marked your payment as received.</>
      : <><strong>Paid {rupees(online)} online.</strong> Verified by Razorpay.{payment.deposit && <> Bring {rupees(rest)} for {host} at the venue.</>}</>}</p></div>;
  }
  if (payment.status === "refund_due" && payment.method === "cash") {
    return <div className="gp"><p><strong>{host} owes you {rupees(refund)}.</strong> You paid at the venue, so {host} has been asked to give it back to you directly.</p></div>;
  }
  if (payment.status === "refund_due" || payment.status === "refund_pending") {
    return <div className="gp"><p><strong>Your refund of {rupees(refund)} is on its way.</strong> Razorpay sends it back to the account you paid from; it usually arrives within 5–7 working days.</p></div>;
  }
  if (payment.status === "refunded" && payment.method === "cash") {
    return <div className="gp"><p><Tick /> <strong>{host} says your {rupees(refund)} has been given back.</strong> If you haven&apos;t received it, report a concern below.</p></div>;
  }
  if (payment.status === "refunded") {
    return <div className="gp"><p><Tick /> <strong>Refunded {rupees(refund)}.</strong> It goes back to the account you paid from, usually within 5–7 working days.</p></div>;
  }
  if (payment.status === "refund_failed") {
    return <div className="gp"><p><strong>Your refund of {rupees(refund)} couldn&apos;t be sent automatically.</strong> {host} has been asked to send it back to you directly. If it hasn&apos;t arrived in a few days, report a concern below.</p></div>;
  }
  if (payment.status === "expired") {
    return <div className="gp"><p><strong>Your place was released</strong> because payment wasn&apos;t made in time. If a payment went through anyway, you get the place back if it&apos;s still free, or a full refund automatically.</p></div>;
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

  useReturned(() => { setBusy(false); void reload().catch(() => undefined); }); // Back from Razorpay, perhaps having paid.
  const pay = async () => {
    setBusy(true);
    try {
      const { url } = await livePost<{ url: string }>(`/events/${encodeURIComponent(event.id)}/checkout`, {});
      window.location.assign(url);
    } catch (error) { showError(error); setBusy(false); }
  };

  return <div className="gp" role="region" aria-labelledby={`pay-${event.id}`}>
    <h2 id={`pay-${event.id}`}>{payment.deposit ? `Pay ${rupees(total)} now to confirm your place` : `Pay ${rupees(total)} to confirm your place`}</h2>
    {confirming
      ? <p role="status">Checking your payment with Razorpay…</p>
      : <p>{payment.dueAt ? <>Pay by <strong>{dueLabel(payment.dueAt)}</strong>, or your place goes to the next person.</> : <>Pay before the gathering starts.</>}</p>}
    <dl className="gp-lines">
      <div><dt>{payment.deposit ? `Half of ${rupees(payment.amount)}, to ${host}` : `Your place, to ${host}`}</dt><dd>{rupees(online)}</dd></div>
      <div><dt>Payment fee{payment.chargePaise === undefined ? " (about)" : ""}</dt><dd>{rupees(fee)}</dd></div>
      <div className="gp-total"><dt>Total now</dt><dd>{rupees(total)}</dd></div>
      {payment.deposit && <div><dt>At the venue</dt><dd>{rupees(rest)}</dd></div>}
    </dl>
    <button type="button" className="mf-btn" disabled={busy || confirming} aria-busy={busy || undefined} onClick={() => void pay()}>
      {busy ? "Opening Razorpay…" : `Pay ${rupees(total)}`}
    </button>
    <p className="mf-hint">Secure payment by Razorpay with UPI, cards or netbanking. The money goes straight to {host}; Mehfil never holds it. Leave more than 24 hours before and {rupees(online)} comes back automatically.</p>
  </div>;
}

/** A small banner pointing back to the payment card, for the pass, plans and the room. */
export function PaymentNudge({ request, onOpen, hostName }: { request: Request; onOpen: () => void; hostName?: string }) {
  const payment = request.payment;
  if (!payment || request.status !== "approved" || payment.status !== "due") return null;
  return <div className="mf gp-nudge">
    <p><strong>{paymentSummary(payment, hostName)}</strong> to keep your place.</p>
    <button type="button" className="mf-btn mf-btn--quiet mf-btn--small" onClick={onOpen}>Pay now</button>
  </div>;
}

/** The host's side, on each guest: where their payment stands and what (if anything) to do. */
export function HostPayment({ request }: { request: Request }) {
  const { run } = useLive();
  const payment = request.payment;
  if (!payment || payment.status === "void") return null;
  const name = (request.guestName || "this guest").split(" ")[0];
  const { online, rest } = totals(payment);
  const refund = refundOf(payment);
  const settle = (action: "received" | "refunded", message: string) => run(() => livePost(`/requests/${encodeURIComponent(request.id)}/payment`, { action })
    .catch((error) => { throw inOurWords(error); }), message);
  const cashRefund = payment.status === "refund_due" && payment.method === "cash";
  const toSend = payment.status === "refund_failed" || cashRefund;

  const text: Record<Payment["status"], string> = {
    due: `Hasn't paid ${rupees(online)} online yet${payment.dueAt ? `. Due by ${dueLabel(payment.dueAt)}` : ""}`,
    received: payment.method === "cash" ? `Paid you ${rupees(payment.amount)}` : `Paid ${rupees(online)} online${payment.deposit ? `, ${rupees(rest)} to collect at the venue` : ""}`,
    "pay-at-venue": `Pays you ${rupees(payment.amount)} at the venue`,
    refund_due: cashRefund ? `You owe them ${rupees(refund)}` : `${rupees(refund)} is going back to them through Razorpay`,
    refund_pending: `${rupees(refund)} is going back to them through Razorpay`,
    refunded: `Got ${rupees(refund)} back`,
    refund_failed: `You owe them ${rupees(refund)}. Razorpay couldn't send it, often because the balance is low`,
    expired: "Didn't pay in time, so the place was released",
    void: "",
  };

  return <div className="hp">
    <p data-owed={toSend || undefined}>{payment.status === "received" || payment.status === "refunded" ? <Icon name="check" size={18} /> : <Icon name="rupee" size={18} />}<span>{text[payment.status]}</span></p>
    {(payment.status === "due" || payment.status === "pay-at-venue") && request.status === "approved" && <ConfirmAction calm label="Mark paid" aria={`Mark ${name} paid`}
      question={`Did ${name} pay you ${rupees(payment.amount)} in person?`} yes="Yes, they paid" no="Not yet" onConfirm={() => settle("received", `Marked ${name} as paid.`)}>We&apos;ll tell them you got it. This can&apos;t be changed back.</ConfirmAction>}
    {toSend && <ConfirmAction calm label="Mark refunded" aria={`Mark refunded: ${name}`}
      question={`Have you sent ${rupees(refund)} back to ${name}?`} yes="Yes, I've sent it" no="Not yet" onConfirm={() => settle("refunded", `Marked ${name}'s refund as sent.`)}>We&apos;ll tell them it&apos;s been sent. This can&apos;t be changed back.</ConfirmAction>}
  </div>;
}

type GatewayStatus = { available: boolean; connected: boolean; account: string | null; mode: "test" | "live" | null };

type GatewayProps = {
  /** Told once it's known, with whether a gathering coming up counts on it. */
  onStatus?: (connected: boolean, needed: boolean) => void;
  intro?: string;
  /** Runs before leaving for Razorpay, to keep what the host was in the middle of. */
  beforeLeaving?: () => Promise<void>;
};

/** Connecting the host's Razorpay account, in Host studio and when pricing a gathering. */
export function GatewaySettings({ onStatus, intro, beforeLeaving }: GatewayProps) {
  const { setNotice, state, userId, today } = useLive();
  const [status, setStatus] = useState<GatewayStatus | "loading" | "failed">("loading");
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState("");
  useReturned(() => setWorking(false));
  const counting = state.events.filter((e) => e.host === userId && e.status !== "cancelled" && e.date >= today && (e.paymentMode === "online" || e.paymentMode === "deposit"));

  const load = async () => {
    setStatus("loading");
    try {
      const found = await liveRequest<GatewayStatus>("/host/payments");
      setStatus(found);
      onStatus?.(found.connected, found.available && counting.length > 0);
    } catch { setStatus("failed"); }
  };
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const connect = async () => {
    setWorking(true);
    setProblem("");
    try {
      await beforeLeaving?.();
      const { url } = await livePost<{ url: string }>("/host/payments/connect", {});
      window.location.assign(url);
    } catch (error) {
      setProblem(/too many/i.test((error as Error)?.message || "") ? "That's five tries in an hour. Wait an hour, then try again." : "Razorpay didn't open. Check your connection and try again.");
      setWorking(false);
    }
  };
  const disconnect = async () => {
    setProblem("");
    try { await livePost("/host/payments/disconnect", {}); } catch (error) {
      setProblem(/in progress/i.test((error as Error)?.message || "") ? "Some guests have paid or are paying you online. You can disconnect once those gatherings are over and any refunds are done." : "Razorpay is still connected. Check your connection and try again.");
      return false;
    }
    setStatus((s) => typeof s === "object" ? { ...s, connected: false, account: null } : s);
    onStatus?.(false, false);
    setNotice("Razorpay disconnected. New guests pay at the venue.");
    return true;
  };

  if (status === "loading") return <p className="mf-hint" role="status">Checking online payments…</p>;
  if (status === "failed") return <div className="mf gw"><p>We couldn&apos;t check your online payments.</p><button type="button" className="mf-btn mf-btn--quiet mf-btn--small" onClick={() => void load()}>Try again</button></div>;
  return <div className="mf gw">
    {intro && <p>{intro}</p>}
    {!status.available ? <p><strong>Online payments aren&apos;t open yet.</strong> Guests can pay you at the venue.</p>
      : status.connected ? <>
        <p className="gw-on"><Icon name="check" /><span><strong>Razorpay connected</strong> Account {status.account}{status.mode === "test" && <em>Test mode: no real money moves</em>}</span></p>
        <p className="mf-hint">Payments go straight into this account and reach your bank in about 2 working days.</p>
        <ConfirmAction label="Disconnect" question="Disconnect Razorpay?" yes="Disconnect" no="Keep it connected" onConfirm={disconnect}>New guests will pay you at the venue instead.</ConfirmAction>
      </> : <>
        {counting.length > 0 && <p className="hs-problem">Razorpay isn&apos;t connected, so new guests for {counting.length === 1 ? counting[0].title : `${counting.length} of your gatherings`} pay you at the venue.</p>}
        <button type="button" className="mf-btn mf-btn--quiet" disabled={working} aria-busy={working || undefined} onClick={() => void connect()}>{working ? "Opening Razorpay" : "Connect Razorpay"}</button>
        <p className="mf-hint">The money goes straight into your account; Mehfil never holds it. New to Razorpay? You can sign up there with your PAN and bank details.</p>
      </>}
    {problem && <p className="mf-error" role="alert">{problem}</p>}
  </div>;
}

function Tick() {
  return <svg className="live-pay-tick" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
}

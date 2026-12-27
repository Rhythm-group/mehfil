import type { NextRequest } from "next/server";
import type { Payment } from "@/types/domain";
import { adminDb, ApiFailure, dbResult } from "./config";
import { currentUser } from "./auth";
import { fail, ok } from "./http";
import { sendQueuedSoon } from "./notifications";
import { paymentWorkSoon } from "./gateway";
import { chargeFor, gatewayConfig } from "./razorpay";

const PAYMENT_STATUSES = new Set<Payment["status"]>(["pay-at-venue", "due", "received", "refund_due", "refund_pending", "refunded", "refund_failed", "expired", "void"]);

/**
 * A request's payment as the guest who pays and the host see it (nobody else receives it).
 * Online payments are verified by Razorpay; "cash" is what the host marked as paid at the venue.
 */
export function paymentOf(row: any): Payment | undefined {
  if (!PAYMENT_STATUSES.has(row.payment_status) || row.companion_of) return undefined;
  if (row.payment_status === "pay-at-venue" && row.status !== "approved") return undefined;
  const online = row.payment_online ?? undefined;
  return {
    status: row.payment_status,
    amount: row.payment_amount ?? 0,
    online,
    deposit: online !== undefined && online < (row.payment_amount ?? 0),
    // Before a payment link exists, an estimate from the configured fee (the link fixes it).
    feePaise: row.payment_fee_paise ?? (row.payment_status === "due" && online ? chargeFor(online, gatewayConfig()?.feePercent ?? 2.36).feePaise : undefined),
    chargePaise: row.payment_charge_paise ?? undefined,
    dueAt: row.payment_due_at || undefined,
    // Money that never went through Razorpay was paid to the host in person, also once it's owed back.
    method: row.gateway_payment_id ? "online" : ["received", "refund_due", "refunded"].includes(row.payment_status) ? "cash" : undefined,
    refundPaise: row.refund_amount_paise ?? undefined,
  };
}

/**
 * POST /requests/:id/payment { action: received | refunded } — the host records a payment made at
 * the venue (cash or UPI there), or a refund they sent back themselves (a cash payment, or an online
 * one Razorpay couldn't refund). Online payments and their refunds are otherwise confirmed by Razorpay.
 */
export async function settlePayment(req: NextRequest, requestId: string) {
  try {
    const user = await currentUser(req);
    const body = await req.json();
    if (!["received", "refunded"].includes(body?.action)) throw new ApiFailure("Invalid payment update", 400);
    const row = dbResult(await (adminDb() as any).rpc("mehfil_settle_payment", { p_request_id: requestId, p_host_id: user.id, p_action: body.action }));
    sendQueuedSoon();
    paymentWorkSoon();
    return ok({ payment: paymentOf(row) });
  } catch (error) { return fail(error); }
}

import type { NextRequest } from "next/server";
import type { Payment } from "@/types/domain";
import { normaliseUpiId, normaliseUtr, paymentCode, UPI_ID_PATTERN } from "@/lib/upi";
import { adminDb, ApiFailure, dbResult, requireText } from "./config";
import { currentUser, ensureProfile } from "./auth";
import { fail, ok } from "./http";
import { sendQueuedSoon } from "./notifications";

const PAYMENT_STATUSES = new Set<Payment["status"]>(["pay-at-venue", "due", "sent", "received", "refund_due", "refunded", "expired", "void"]);

export type HostUpi = { upiId: string; payeeName: string };

/**
 * A request's payment as one person sees it. Only the guest who pays (with who to pay, while they
 * still owe) and the host ever receive it; friends and other guests don't.
 */
export function paymentOf(row: any, payee?: HostUpi): Payment | undefined {
  if (!PAYMENT_STATUSES.has(row.payment_status) || row.companion_of) return undefined;
  if (row.payment_status === "pay-at-venue" && row.status !== "approved") return undefined;
  const owing = row.status === "approved" && (row.payment_status === "due" || row.payment_status === "sent");
  return {
    status: row.payment_status,
    amount: row.payment_amount ?? 0,
    dueAt: row.payment_due_at || undefined,
    ref: row.payment_ref || undefined,
    code: paymentCode(row.id),
    upiId: owing ? payee?.upiId : undefined,
    payeeName: owing ? payee?.payeeName : undefined,
  };
}

/** UPI IDs (and the name to show the guest's UPI app) for these hosts. */
export async function hostUpis(hostIds: string[]) {
  const found = new Map<string, HostUpi>();
  if (!hostIds.length) return found;
  const rows: any[] = dbResult(await adminDb().from("host_payment_details")
    .select("user_id, upi_id, host:users!user_id(name)").in("user_id", [...new Set(hostIds)])) || [];
  for (const row of rows) found.set(row.user_id, { upiId: row.upi_id, payeeName: row.host?.name || "Mehfil host" });
  return found;
}

/** A priced gathering needs somewhere for guests to pay. */
export async function requireUpiForPrice(hostId: string, priceInr: number | undefined) {
  if (!priceInr || priceInr <= 0) return;
  if (!(await hostUpis([hostId])).has(hostId)) throw new ApiFailure("Add your UPI ID so guests can pay you", 400);
}

/** GET /host/payment — the host's UPI ID. */
export async function getHostPayment(req: NextRequest) {
  try {
    const user = await currentUser(req);
    const row = dbResult(await adminDb().from("host_payment_details").select("upi_id").eq("user_id", user.id).maybeSingle());
    return ok({ upiId: row?.upi_id || "" });
  } catch (error) { return fail(error); }
}

/** PUT /host/payment { upiId } — save the UPI ID guests pay. Only verified hosts. */
export async function saveHostPayment(req: NextRequest) {
  try {
    const user = await currentUser(req);
    const profile = await ensureProfile(user);
    if (!profile.host_verified) throw new ApiFailure("Host verification required", 403);
    const body = await req.json();
    const upiId = normaliseUpiId(requireText(body?.upiId, "UPI ID", 270));
    if (!UPI_ID_PATTERN.test(upiId)) throw new ApiFailure("Enter a UPI ID like name@bank", 400);
    dbResult(await adminDb().from("host_payment_details")
      .upsert({ user_id: user.id, upi_id: upiId, updated_at: new Date().toISOString() }).select("user_id").single());
    return ok({ upiId });
  } catch (error) { return fail(error); }
}

/**
 * POST /events/:id/payment { ref } — the guest says they've paid, with the 12-digit UPI reference.
 * Within 30 minutes of their place being released it still counts: placeKept says whether they
 * got the place back or the host now owes them a refund.
 */
export async function markPaid(req: NextRequest, eventId: string) {
  try {
    const user = await currentUser(req);
    const body = await req.json();
    const ref = normaliseUtr(requireText(body?.ref, "UPI reference", 40));
    const row = dbResult(await (adminDb() as any).rpc("mehfil_mark_paid", { p_event_id: eventId, p_user_id: user.id, p_ref: ref }));
    sendQueuedSoon();
    return ok({ payment: paymentOf(row), placeKept: row.status === "approved" });
  } catch (error) { return fail(error); }
}

/** POST /requests/:id/payment { action: received | not_received | refunded } — the host settles it. */
export async function settlePayment(req: NextRequest, requestId: string) {
  try {
    const user = await currentUser(req);
    const body = await req.json();
    if (!["received", "not_received", "refunded"].includes(body?.action)) throw new ApiFailure("Invalid payment update", 400);
    const row = dbResult(await (adminDb() as any).rpc("mehfil_settle_payment", { p_request_id: requestId, p_host_id: user.id, p_action: body.action }));
    sendQueuedSoon();
    return ok({ payment: paymentOf(row) });
  } catch (error) { return fail(error); }
}

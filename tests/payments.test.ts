import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { normaliseUtr, paymentCode, upiPayLink, UPI_ID_PATTERN, UTR_PATTERN } from "@/lib/upi";
import { paymentOf } from "@/server/production/payments";
import { noticeCopy } from "@/lib/notification-copy";

test("UPI: IDs, references and the pay link", () => {
  for (const ok of ["mira.kapoor@okhdfc", "9876543210@ybl", "a_b-c@paytm"]) assert.ok(UPI_ID_PATTERN.test(ok), ok);
  for (const bad of ["mira", "@okhdfc", "mira@", "mira kapoor@okhdfc", "mira@ok-hdfc", "m@1bank"]) assert.ok(!UPI_ID_PATTERN.test(bad), bad);
  assert.ok(UTR_PATTERN.test(normaliseUtr("4123 5678 9012")));
  assert.ok(!UTR_PATTERN.test(normaliseUtr("41235678901")));
  assert.equal(paymentCode("3f9a2c1d-0000-4000-8000-000000000000"), "MEHFIL 3F9A2C");
  const link = upiPayLink({ upiId: "mira.kapoor@okhdfc", payeeName: "Mira Kapoor", amount: 800, note: "MEHFIL 3F9A2C" });
  assert.equal(link, "upi://pay?pa=mira.kapoor%40okhdfc&pn=Mira%20Kapoor&am=800.00&cu=INR&tn=MEHFIL%203F9A2C");
});

test("Payments: who sees what", () => {
  const row = { id: "3f9a2c1d", status: "approved", payment_status: "due", payment_amount: 800, payment_due_at: "2027-01-02T12:00:00Z", payment_ref: null, companion_of: null };
  const payee = { upiId: "mira@okhdfc", payeeName: "Mira Kapoor" };
  // The guest who owes sees who to pay; the host's view (no payee) doesn't carry it.
  assert.equal(paymentOf(row, payee)?.upiId, "mira@okhdfc");
  assert.equal(paymentOf(row)?.upiId, undefined);
  // Once paid and confirmed, the UPI ID is no longer sent.
  assert.equal(paymentOf({ ...row, payment_status: "received" }, payee)?.upiId, undefined);
  // Free places, friends (+1) and the old "paid" value carry no payment.
  assert.equal(paymentOf({ ...row, payment_status: null }), undefined);
  assert.equal(paymentOf({ ...row, companion_of: "other" }), undefined);
  assert.equal(paymentOf({ ...row, payment_status: "paid" }), undefined);
});

test("Payments: notices say what is owed", () => {
  const facts = { eventTitle: "Pottery", amount: 800, hostName: "Mira", dueAt: "2027-01-02T12:30:00Z" };
  const approved = noticeCopy("approved", facts);
  assert.match(approved.title, /pay to keep your place/);
  assert.match(approved.body, /₹800 to Mira by UPI by Sat, 2 Jan, 6 pm IST/);
  assert.equal(approved.cta, "Pay now");
  // Free gatherings read as before; a host without a UPI ID means paying at the venue.
  assert.doesNotMatch(noticeCopy("approved", { eventTitle: "Book swap" }).body, /₹/);
  assert.match(noticeCopy("approved", { ...facts, payAtVenue: true }).body, /at the venue/);
  assert.match(noticeCopy("cancelled", { ...facts, refundDue: true }).body, /owes you a refund/);
  assert.doesNotMatch(noticeCopy("cancelled", facts).body, /refund/);
  assert.match(noticeCopy("host_payment_sent", { ...facts, guestName: "Aanya", paymentRef: "9012" }).body, /ending 9012/);
  assert.match(noticeCopy("late_payment_kept", facts).body, /still free, so it's yours again/);
  assert.match(noticeCopy("late_payment_refund", facts).body, /Mira owes you ₹800/);
  assert.match(noticeCopy("host_refund_due", { ...facts, guestName: "Aanya", latePayment: true, paymentRef: "9012" }).body, /just after the deadline \(UPI reference ending 9012\)/);
  assert.match(noticeCopy("host_price_lowered", { eventTitle: "Pottery", count: 2, amount: 300 }).body, /2 guests had already paid the old price, ₹300 more in total/);
  for (const kind of ["payment_reminder", "payment_expired", "payment_received", "payment_not_received", "refund_due", "refunded", "host_payment_expired", "host_refund_due"]) {
    assert.notEqual(noticeCopy(kind, facts).body, "There's an update about this gathering.", kind);
  }
});

test("Payments: endpoints need sign-in", async () => {
  const { POST: markPaid } = await import("@/app/api/v1/events/[id]/payment/route");
  const { POST: settle } = await import("@/app/api/v1/requests/[id]/payment/route");
  const { GET: getUpi, PUT: putUpi } = await import("@/app/api/v1/host/payment/route");
  const params = { params: Promise.resolve({ id: "x" }) };
  const body = { method: "POST", body: JSON.stringify({ ref: "123456789012", action: "received", upiId: "a@okhdfc" }) };
  for (const response of [
    await markPaid(new NextRequest("http://localhost/api/v1/events/x/payment/", body), params),
    await settle(new NextRequest("http://localhost/api/v1/requests/x/payment/", body), params),
    await getUpi(new NextRequest("http://localhost/api/v1/host/payment/")),
    await putUpi(new NextRequest("http://localhost/api/v1/host/payment/", { ...body, method: "PUT" })),
  ]) assert.equal(response.status, 401);
});

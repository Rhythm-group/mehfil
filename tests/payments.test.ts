import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { NextRequest } from "next/server";
import { authorizeUrl, chargeFor, decryptToken, encryptToken, payToken, readPayToken, verifyWebhookSignature, gatewayConfig } from "@/server/production/razorpay";
import { paymentOf } from "@/server/production/payments";
import { noticeCopy } from "@/lib/notification-copy";

const SECRET = "a-gateway-secret-that-is-at-least-32-characters-long";
const GATEWAY_ENV = {
  RAZORPAY_CLIENT_ID: "client_test", RAZORPAY_CLIENT_SECRET: "secret_test", RAZORPAY_WEBHOOK_SECRET: "whook_test",
  MEHFIL_GATEWAY_SECRET: SECRET, MEHFIL_SITE_URL: "https://mehfil.example",
};
async function withEnv<T>(env: Record<string, string | undefined>, run: () => Promise<T> | T): Promise<T> {
  const saved = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
  Object.entries(env).forEach(([k, v]) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; });
  try { return await run(); } finally { Object.entries(saved).forEach(([k, v]) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; }); }
}

test("Razorpay settings: off until complete, test mode by default", async () => {
  await withEnv({ ...GATEWAY_ENV, RAZORPAY_WEBHOOK_SECRET: undefined }, () => assert.equal(gatewayConfig(), null));
  await withEnv({ ...GATEWAY_ENV, MEHFIL_GATEWAY_SECRET: "short" }, () => assert.equal(gatewayConfig(), null));
  await withEnv(GATEWAY_ENV, () => {
    const config = gatewayConfig();
    assert.equal(config?.mode, "test");
    assert.equal(config?.feePercent, 2.36);
  });
  await withEnv({ ...GATEWAY_ENV, RAZORPAY_MODE: "live", MEHFIL_PAYMENT_FEE_PERCENT: "99" }, () => {
    assert.equal(gatewayConfig()?.mode, "live");
    assert.equal(gatewayConfig()?.feePercent, 2.36); // An out-of-range fee falls back.
  });
});

test("Razorpay: hosts' tokens are encrypted, and tampering is caught", () => {
  const sealed = encryptToken("rzp_access_token_123", SECRET);
  assert.ok(!sealed.includes("rzp_access_token_123"));
  assert.notEqual(encryptToken("rzp_access_token_123", SECRET), sealed); // A fresh IV each time.
  assert.equal(decryptToken(sealed, SECRET), "rzp_access_token_123");
  const parts = sealed.split(".");
  parts[3] = Buffer.from("tampered").toString("base64url");
  assert.throws(() => decryptToken(parts.join("."), SECRET));
  assert.throws(() => decryptToken(sealed, "another-secret-that-is-at-least-32-characters"));
});

test("Razorpay: pay links in emails are signed per place", () => {
  const token = payToken("3f9a2c1d-0000-4000-8000-000000000000", SECRET);
  assert.equal(readPayToken(token, SECRET), "3f9a2c1d-0000-4000-8000-000000000000");
  const [id64, sig] = token.split(".");
  const other = Buffer.from("aaaaaaaa-0000-4000-8000-000000000000").toString("base64url");
  assert.equal(readPayToken(`${other}.${sig}`, SECRET), null); // Another place's id with this signature.
  assert.equal(readPayToken(`${id64}.${sig.slice(0, -1)}x`, SECRET), null);
  assert.equal(readPayToken(token, "another-secret-that-is-at-least-32-characters"), null);
  assert.equal(readPayToken("garbage", SECRET), null);
});

test("Razorpay: the guest's total adds the payment fee, rounded up to the paisa", () => {
  assert.deepEqual(chargeFor(200, 2.36), { basePaise: 20000, feePaise: 472, chargePaise: 20472 });
  assert.deepEqual(chargeFor(150, 2.36), { basePaise: 15000, feePaise: 354, chargePaise: 15354 });
  assert.deepEqual(chargeFor(1, 2.36), { basePaise: 100, feePaise: 3, chargePaise: 103 });
  assert.equal(chargeFor(500, 0).chargePaise, 50000);
});

test("Razorpay: webhooks must carry the right signature for the exact body", () => {
  const body = JSON.stringify({ event: "payment_link.paid", account_id: "acc_1" });
  const sig = createHmac("sha256", "whook_test").update(body).digest("hex");
  assert.ok(verifyWebhookSignature(body, sig, "whook_test"));
  assert.ok(!verifyWebhookSignature(body + " ", sig, "whook_test"));
  assert.ok(!verifyWebhookSignature(body, sig, "other"));
  assert.ok(!verifyWebhookSignature(body, null, "whook_test"));
  assert.ok(!verifyWebhookSignature(body, "short", "whook_test"));
});

test("Razorpay: connecting asks for read-write on the host's account, with state", async () => {
  await withEnv(GATEWAY_ENV, () => {
    const url = new URL(authorizeUrl(gatewayConfig()!, { state: "st4te", redirectUri: "https://mehfil.example/api/v1/host/payments/callback/" }));
    assert.equal(url.origin + url.pathname, "https://auth.razorpay.com/authorize");
    assert.equal(url.searchParams.get("scope"), "read_write");
    assert.equal(url.searchParams.get("state"), "st4te");
    assert.equal(url.searchParams.get("response_type"), "code");
  });
});

test("Payments: what the guest and host see", () => {
  const row = { id: "r1", status: "approved", payment_status: "due", payment_amount: 600, payment_online: 300, payment_due_at: "2027-01-02T12:00:00Z", companion_of: null };
  const due = paymentOf(row)!;
  assert.equal(due.deposit, true);
  assert.equal(due.online, 300);
  assert.equal(due.feePaise, 708); // An estimate until a link exists.
  assert.equal(due.chargePaise, undefined);
  assert.equal(paymentOf({ ...row, payment_fee_paise: 710, payment_charge_paise: 30710 })!.chargePaise, 30710);
  assert.equal(paymentOf({ ...row, payment_status: "received", gateway_payment_id: "pay_1" })!.method, "online");
  assert.equal(paymentOf({ ...row, payment_status: "received" })!.method, "cash");
  // Free places, friends, and the old direct-UPI states carry nothing.
  assert.equal(paymentOf({ ...row, payment_status: null }), undefined);
  assert.equal(paymentOf({ ...row, companion_of: "other" }), undefined);
  assert.equal(paymentOf({ ...row, payment_status: "sent" }), undefined);
  assert.equal(paymentOf({ ...row, payment_status: "pay-at-venue", status: "waitlisted" }), undefined);
});

test("Payments: notices say what to pay online and what at the venue", () => {
  const facts = { eventTitle: "Pottery", amount: 300, hostName: "Mira", dueAt: "2027-01-02T12:30:00Z", deposit: true, restAtVenue: 300 };
  const approved = noticeCopy("approved", facts);
  assert.equal(approved.cta, "Pay now");
  assert.match(approved.body, /pay ₹300 online by Sat, 2 Jan, 6 pm IST.*The other ₹300 is paid to Mira at the venue/);
  assert.match(noticeCopy("payment_reminder", facts).body, /Pay ₹300 online.*The other ₹300 is paid to Mira at the venue/);
  assert.doesNotMatch(noticeCopy("payment_reminder", { ...facts, deposit: false, restAtVenue: 0 }).body, /venue/);
  assert.match(noticeCopy("late_payment_kept", facts).body, /Razorpay has confirmed your payment/);
  assert.match(noticeCopy("approved", { ...facts, payAtVenue: true }).body, /at the venue/);
  assert.doesNotMatch(noticeCopy("approved", { eventTitle: "Book swap" }).body, /₹/);
  assert.match(noticeCopy("host_payment_received", { ...facts, guestName: "Aanya" }).body, /paid online through Razorpay into your account/);
  assert.match(noticeCopy("host_refund_failed", { ...facts, guestName: "Aanya" }).body, /send it back yourself/);
  assert.match(noticeCopy("refunded", facts).body, /5–7 working days/);
  assert.match(noticeCopy("host_price_lowered", { eventTitle: "Pottery", count: 2, amount: 300 }).body, /2 guests had already paid the old price/);
  for (const kind of ["payment_reminder", "payment_expired", "payment_received", "refund_due", "late_payment_refund", "late_payment_kept", "host_payment_expired", "host_refund_due"]) {
    assert.notEqual(noticeCopy(kind, facts).body, "There's an update about this gathering.", kind);
  }
});

test("Payments: endpoints need sign-in, the sync needs the schedule's secret, webhooks a valid signature", async () => {
  const { POST: checkout } = await import("@/app/api/v1/events/[id]/checkout/route");
  const { POST: settle } = await import("@/app/api/v1/requests/[id]/payment/route");
  const { GET: status } = await import("@/app/api/v1/host/payments/route");
  const { POST: connect } = await import("@/app/api/v1/host/payments/connect/route");
  const { POST: disconnect } = await import("@/app/api/v1/host/payments/disconnect/route");
  const { POST: sync } = await import("@/app/api/v1/payments/sync/route");
  const { POST: webhook } = await import("@/app/api/v1/payments/webhook/route");
  const { GET: pay } = await import("@/app/api/v1/pay/[token]/route");
  const params = { params: Promise.resolve({ id: "x" }) };
  const post = (path: string, body: unknown = {}) => new NextRequest(`http://localhost${path}`, { method: "POST", body: JSON.stringify(body) });
  await withEnv({ ...GATEWAY_ENV, MEHFIL_CRON_SECRET: "cron-secret-that-is-at-least-32-characters-long" }, async () => {
    for (const response of [
      await checkout(post("/api/v1/events/x/checkout/"), params),
      await settle(post("/api/v1/requests/x/payment/", { action: "received" }), params),
      await status(new NextRequest("http://localhost/api/v1/host/payments/")),
      await connect(post("/api/v1/host/payments/connect/")),
      await disconnect(post("/api/v1/host/payments/disconnect/")),
      await sync(post("/api/v1/payments/sync/")),
    ]) assert.equal(response.status, 401);
    const unsigned = await webhook(new NextRequest("http://localhost/api/v1/payments/webhook/", { method: "POST", body: "{}", headers: { "x-razorpay-signature": "bad" } }));
    assert.equal(unsigned.status, 401);
    // A forged pay link goes back to Discover instead of anyone's payment page.
    const forged = await pay(new NextRequest("http://localhost/api/v1/pay/abc.def/"), { params: Promise.resolve({ token: "abc.def" }) });
    assert.equal(forged.status, 303);
    assert.match(forged.headers.get("location") || "", /\/events\/$/);
  });
});

test("money paid in person is still the host's to give back once it's owed", () => {
  const cash = { payment_amount: 300, payment_status: "refund_due", status: "cancelled" };
  assert.equal(paymentOf(cash)?.method, "cash");
  assert.equal(paymentOf({ ...cash, payment_status: "refunded" })?.method, "cash");
  assert.equal(paymentOf({ ...cash, gateway_payment_id: "pay_1" })?.method, "online");
  assert.equal(paymentOf({ ...cash, payment_status: "due" })?.method, undefined);
});

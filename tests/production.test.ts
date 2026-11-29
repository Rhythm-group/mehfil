import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";

process.env.NEXT_PUBLIC_MEHFIL_MODE = "production";

test("production rejects demo identity and payment paths", async () => {
  const { POST: sendOtp } = await import("@/app/api/v1/auth/otp/send/route");
  const { POST: pay } = await import("@/app/api/v1/payments/checkout/route");
  const otp = await sendOtp(new NextRequest("http://localhost/api/v1/auth/otp/send", {
    method: "POST", body: JSON.stringify({ phone: "9000000002" }),
  }));
  const payment = await pay(new NextRequest("http://localhost/api/v1/payments/checkout", {
    method: "POST", body: JSON.stringify({ amount: 100, paymentId: "fake" }),
  }));
  assert.equal(otp.status, 501);
  assert.equal(payment.status, 501);
});

test("production mutations require a verified user session", async () => {
  const { POST: create } = await import("@/app/api/v1/events/route");
  const { POST: reserve } = await import("@/app/api/v1/events/[id]/rsvp/route");
  const { POST: checkIn } = await import("@/app/api/v1/organizer/check-in/route");
  const request = (path: string) => new NextRequest(`http://localhost${path}`, {
    method: "POST", body: JSON.stringify({ userId: "Mira", hostUserId: "Mira" }),
  });
  assert.equal((await create(request("/api/v1/events"))).status, 401);
  assert.equal((await reserve(request("/api/v1/events/sunday-table/rsvp"), {
    params: Promise.resolve({ id: "sunday-table" }),
  })).status, 401);
  assert.equal((await checkIn(request("/api/v1/organizer/check-in"))).status, 401);
});

test("production fails closed when database credentials are absent", async () => {
  const { GET: health } = await import("@/app/api/v1/health/route");
  const { GET: state } = await import("@/app/api/v1/state/route");
  assert.equal((await health()).status, 503);
  assert.equal((await state(new NextRequest("http://localhost/api/v1/state"))).status, 503);
});

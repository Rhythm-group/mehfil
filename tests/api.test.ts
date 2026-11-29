import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";

test("API: disabled mock and payment endpoints return 501 in production", async () => {
  const { POST: sendOtp } = await import("@/app/api/v1/auth/otp/send/route");
  const { POST: verifyOtp } = await import("@/app/api/v1/auth/otp/verify/route");
  const { POST: checkout } = await import("@/app/api/v1/payments/checkout/route");
  const { POST: kycAadhaar } = await import("@/app/api/v1/host/kyc/verify-aadhaar/route");
  const { POST: kycPan } = await import("@/app/api/v1/host/kyc/verify-pan/route");

  const req = (path: string) => new NextRequest(`http://localhost${path}`, { method: "POST" });

  const resSendOtp = await sendOtp(req("/api/v1/auth/otp/send"));
  assert.equal(resSendOtp.status, 501);

  const resVerifyOtp = await verifyOtp(req("/api/v1/auth/otp/verify"));
  assert.equal(resVerifyOtp.status, 501);

  const resCheckout = await checkout(req("/api/v1/payments/checkout"));
  assert.equal(resCheckout.status, 501);

  const resAadhaar = await kycAadhaar(req("/api/v1/host/kyc/verify-aadhaar"));
  assert.equal(resAadhaar.status, 501);

  const resPan = await kycPan(req("/api/v1/host/kyc/verify-pan"));
  assert.equal(resPan.status, 501);
});

test("API: protected production endpoints reject requests without bearer authentication", async () => {
  const { POST: createEvent } = await import("@/app/api/v1/events/route");
  const { POST: reserve } = await import("@/app/api/v1/events/[id]/rsvp/route");
  const { POST: cancel } = await import("@/app/api/v1/events/[id]/cancel/route");
  const { POST: cancelEvent } = await import("@/app/api/v1/events/[id]/cancel-event/route");
  const { POST: addMessage } = await import("@/app/api/v1/events/[id]/messages/route");
  const { POST: addReview } = await import("@/app/api/v1/events/[id]/reviews/route");
  const { POST: submitReport } = await import("@/app/api/v1/events/[id]/reports/route");
  const { POST: checkIn } = await import("@/app/api/v1/organizer/check-in/route");
  const { GET: roster } = await import("@/app/api/v1/organizer/events/[id]/roster/route");
  const { POST: decide } = await import("@/app/api/v1/requests/[id]/status/route");
  const { GET: getHostApp, POST: postHostApp } = await import("@/app/api/v1/host/application/route");
  const { GET: getMe, PATCH: patchMe } = await import("@/app/api/v1/users/me/route");

  const unauthPost = (path: string) => new NextRequest(`http://localhost${path}`, {
    method: "POST",
    body: JSON.stringify({ userId: "spoofed-user" }),
  });
  const unauthGet = (path: string) => new NextRequest(`http://localhost${path}`, { method: "GET" });
  const params = Promise.resolve({ id: "test-event-1" });

  assert.equal((await createEvent(unauthPost("/api/v1/events"))).status, 401);
  assert.equal((await reserve(unauthPost("/api/v1/events/test-event-1/rsvp"), { params })).status, 401);
  assert.equal((await cancel(unauthPost("/api/v1/events/test-event-1/cancel"), { params })).status, 401);
  assert.equal((await cancelEvent(unauthPost("/api/v1/events/test-event-1/cancel-event"), { params })).status, 401);
  assert.equal((await addMessage(unauthPost("/api/v1/events/test-event-1/messages"), { params })).status, 401);
  assert.equal((await addReview(unauthPost("/api/v1/events/test-event-1/reviews"), { params })).status, 401);
  assert.equal((await submitReport(unauthPost("/api/v1/events/test-event-1/reports"), { params })).status, 401);
  assert.equal((await checkIn(unauthPost("/api/v1/organizer/check-in"))).status, 401);
  assert.equal((await roster(unauthGet("/api/v1/organizer/events/test-event-1/roster"), { params })).status, 401);
  assert.equal((await decide(unauthPost("/api/v1/requests/test-event-1/status"), { params })).status, 401);
  assert.equal((await getHostApp(unauthGet("/api/v1/host/application"))).status, 401);
  assert.equal((await postHostApp(unauthPost("/api/v1/host/application"))).status, 401);
  assert.equal((await getMe(unauthGet("/api/v1/users/me"))).status, 401);
  assert.equal((await patchMe(new NextRequest("http://localhost/api/v1/users/me", { method: "PATCH", body: "{}" }))).status, 401);
});

test("API: public production endpoints fail closed with 503 when database credentials are not configured", async () => {
  const { GET: health } = await import("@/app/api/v1/health/route");
  const { GET: state } = await import("@/app/api/v1/state/route");
  const { GET: listEvents } = await import("@/app/api/v1/events/route");
  const { GET: eventDetail } = await import("@/app/api/v1/events/[id]/route");
  const { GET: quota } = await import("@/app/api/v1/events/[id]/quota/route");

  const req = (path: string) => new NextRequest(`http://localhost${path}`);
  const params = Promise.resolve({ id: "test-event-1" });

  const healthRes = await health();
  assert.equal(healthRes.status, 503);
  assert.equal(healthRes.headers.get("Cache-Control"), "no-store");

  const stateRes = await state(req("/api/v1/state"));
  assert.equal(stateRes.status, 503);

  const listRes = await listEvents(req("/api/v1/events"));
  assert.equal(listRes.status, 503);

  const detailRes = await eventDetail(req("/api/v1/events/test-event-1"), { params });
  assert.equal(detailRes.status, 503);

  const quotaRes = await quota(req("/api/v1/events/test-event-1/quota"), { params });
  assert.equal(quotaRes.status, 503);
});

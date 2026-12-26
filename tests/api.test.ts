import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";

test("API: protected production endpoints reject requests without bearer authentication", async () => {
  const { POST: createEvent } = await import("@/app/api/v1/events/route");
  const { POST: reserve } = await import("@/app/api/v1/events/[id]/rsvp/route");
  const { POST: cancel } = await import("@/app/api/v1/events/[id]/cancel/route");
  const { POST: cancelEvent } = await import("@/app/api/v1/events/[id]/cancel-event/route");
  const { POST: addMessage } = await import("@/app/api/v1/events/[id]/messages/route");
  const { POST: addReview } = await import("@/app/api/v1/events/[id]/reviews/route");
  const { POST: submitReport } = await import("@/app/api/v1/events/[id]/reports/route");
  const { POST: checkIn } = await import("@/app/api/v1/organizer/check-in/route");
  const { POST: decide } = await import("@/app/api/v1/requests/[id]/status/route");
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
  assert.equal((await decide(unauthPost("/api/v1/requests/test-event-1/status"), { params })).status, 401);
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

  // Signed-out visitors have no private state, so /state answers without touching the database.
  const stateRes = await state(req("/api/v1/state"));
  assert.equal(stateRes.status, 200);
  assert.deepEqual((await stateRes.json()).data.events, []);

  const listRes = await listEvents(req("/api/v1/events"));
  assert.equal(listRes.status, 503);
  assert.equal((await listEvents(req("/api/v1/events?cursor=not-a-cursor"))).status, 400);
  assert.equal((await listEvents(req("/api/v1/events?category=Nope"))).status, 400);

  const detailRes = await eventDetail(req("/api/v1/events/test-event-1"), { params });
  assert.equal(detailRes.status, 503);

  const quotaRes = await quota(req("/api/v1/events/test-event-1/quota"), { params });
  assert.equal(quotaRes.status, 503);
});

test("API addresses end with a slash, before any query string, so calls are never redirected", async () => {
  const { apiUrl } = await import("../lib/api/live");
  assert.equal(apiUrl("/state"), "/api/v1/state/");
  assert.equal(apiUrl("/events?city=Pune&cursor=2027-01-01|18:00|e1"), "/api/v1/events/?city=Pune&cursor=2027-01-01|18:00|e1");
  assert.equal(apiUrl("/events/e1/messages?since=2026-12-26T10:00:00.000Z"), "/api/v1/events/e1/messages/?since=2026-12-26T10:00:00.000Z");
  assert.equal(apiUrl("/users/me/"), "/api/v1/users/me/");
  assert.equal(apiUrl("/cities?q=pune?x"), "/api/v1/cities/?q=pune?x", "only the first ? starts the query");
});

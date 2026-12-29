import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";

test("drafts and cover uploads require sign-in", async () => {
  const drafts = await import("../app/api/v1/host/drafts/route");
  const upload = await import("../app/api/v1/uploads/cover/route");
  assert.equal((await drafts.GET(new NextRequest("http://localhost/api/v1/host/drafts"))).status, 401);
  assert.equal((await upload.POST(new NextRequest("http://localhost/api/v1/uploads/cover", { method: "POST" }))).status, 401);
});

test("anyone with a finished profile can publish, which makes them a host, with no ID check", async () => {
  const { createEvent } = await import("../server/production/operations");
  const body = JSON.stringify({
    title: "Board games", category: "Games", area: "Kothrud", city: "Pune", date: "2099-01-01", time: "18:00", end: "20:00", capacity: 6,
    description: "Play games together.", rules: "Be kind.", address: "12 MG Road", color: "orange", symbol: "dice", joinMode: "open",
  });
  const publish = async (profile: Record<string, unknown>, allowed = true) => {
    const steps: string[] = [];
    const db = { from: (table: string) => ({
      update: (values: Record<string, unknown>) => ({ eq: async () => { steps.push(`${table} host_verified ${values.host_verified}`); return { data: null, error: null }; } }),
      insert: (row: Record<string, unknown>) => ({ select: () => ({ single: async () => { steps.push(`${table} insert`); return { data: row, error: null }; } }) }),
    }) };
    const res = await createEvent(new NextRequest("http://localhost/api/v1/events", { method: "POST", body }), {
      db: () => db, currentUser: async () => ({ id: "h1", phone: "+919000000001" }),
      ensureProfile: async () => ({ id: "h1", name: "Mira K", email: "mira@example.com", dob: "1990-01-01", host_verified: false, ...profile }) as any,
      takeAction: async (_user, action) => { steps.push(action); if (!allowed) throw new ApiFailure("Too many", 429); },
      sendQueuedSoon: () => undefined,
    });
    return { status: res.status, steps };
  };
  const { ApiFailure } = await import("../server/production/config");
  assert.deepEqual(await publish({}), { status: 201, steps: ["publish", "users host_verified true", "events insert"] });
  assert.deepEqual(await publish({ host_verified: true }), { status: 201, steps: ["publish", "events insert"] });
  assert.deepEqual(await publish({}, false), { status: 429, steps: ["publish"] });
  for (const missing of [{ name: "New member" }, { email: "h1@placeholder.invalid" }, { dob: null }]) {
    assert.deepEqual(await publish(missing), { status: 403, steps: [] });
  }
});

test("room chat routes require sign-in", async () => {
  const messages = await import("../app/api/v1/events/[id]/messages/route");
  const moderate = await import("../app/api/v1/events/[id]/messages/[messageId]/route");
  const room = await import("../app/api/v1/events/[id]/room/route");
  const params = Promise.resolve({ id: "e1", messageId: "m1" });
  assert.equal((await messages.GET(new NextRequest("http://localhost/api/v1/events/e1/messages?since=2026-01-01T00:00:00Z"), { params })).status, 401);
  assert.equal((await messages.POST(new NextRequest("http://localhost/api/v1/events/e1/messages", { method: "POST", body: "{}" }), { params })).status, 401);
  assert.equal((await moderate.PATCH(new NextRequest("http://localhost/api/v1/events/e1/messages/m1", { method: "PATCH", body: '{"action":"delete"}' }), { params })).status, 401);
  assert.equal((await room.GET(new NextRequest("http://localhost/api/v1/events/e1/room"), { params })).status, 401);
});

test("public listings are cacheable for signed-out visitors only", async () => {
  const { okPublic, ok } = await import("../server/production/http");
  const cached = okPublic({ events: [] });
  assert.match(cached.headers.get("cache-control") || "", /public, s-maxage=30/);
  assert.equal(cached.headers.get("vary"), "Authorization");
  assert.equal(ok({}).headers.get("cache-control"), "no-store");
});

test("tokens without a valid signature are rejected before any database work", async () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key";
  const { currentUser } = await import("../server/production/auth");
  const forged = ["eyJhbGciOiJub25lIn0", Buffer.from(JSON.stringify({ sub: "x", role: "authenticated", phone: "+919", exp: 4102444800 })).toString("base64url"), ""].join(".");
  await assert.rejects(currentUser(new NextRequest("http://localhost/x", { headers: { authorization: `Bearer ${forged}` } })), (error: Error & { status?: number }) => [401, 503].includes(error.status ?? 0));
  await assert.rejects(currentUser(new NextRequest("http://localhost/x")), (error: Error & { status?: number }) => error.status === 401);
});

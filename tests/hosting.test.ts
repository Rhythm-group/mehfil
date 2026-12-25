import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { NextRequest } from "next/server";

test("identity verification stays off until a provider is configured", async () => {
  delete process.env.MEHFIL_IDENTITY_PROVIDER;
  const { identityProvider } = await import("../server/production/identity");
  assert.equal(identityProvider(), null);
});

test("the mock provider is never available in production", async () => {
  const { identityProvider } = await import("../server/production/identity");
  const env = process.env as Record<string, string | undefined>;
  const previous = env.NODE_ENV;
  process.env.MEHFIL_IDENTITY_PROVIDER = "mock";
  try {
    env.NODE_ENV = "production";
    assert.equal(identityProvider(), null);
    env.NODE_ENV = "test";
    assert.equal(identityProvider()?.id, "mock");
  } finally {
    env.NODE_ENV = previous;
    delete process.env.MEHFIL_IDENTITY_PROVIDER;
  }
});

test("PKCE challenge matches its verifier and identity hashes are keyed and stable", async () => {
  const { newPkcePair, identityHash } = await import("../server/production/identity");
  const { verifier, challenge } = newPkcePair();
  assert.equal(crypto.createHash("sha256").update(verifier).digest("base64url"), challenge);
  assert.equal(identityHash("digilocker", "abc"), identityHash("digilocker", "abc"));
  assert.notEqual(identityHash("digilocker", "abc"), identityHash("digilocker", "abd"));
  assert.notEqual(identityHash("digilocker", "abc"), crypto.createHash("sha256").update("digilocker:abc").digest("hex"));
});

test("starting verification requires sign-in", async () => {
  const { POST } = await import("../app/api/v1/host/verification/route");
  const res = await POST(new NextRequest("http://localhost/api/v1/host/verification", { method: "POST" }));
  assert.equal(res.status, 401);
});

test("the DigiLocker callback refuses cancelled or unbound sessions before touching the database", async () => {
  const { GET } = await import("../app/api/v1/host/verification/callback/route");
  const cancelled = await GET(new NextRequest("http://localhost/api/v1/host/verification/callback?error=access_denied&state=s"));
  assert.equal(cancelled.status, 303);
  assert.match(cancelled.headers.get("location") || "", /\/host\/\?verification=cancelled$/);
  // A state without the matching browser cookie (e.g. a link started by someone else) is rejected.
  const unbound = await GET(new NextRequest("http://localhost/api/v1/host/verification/callback?state=abc&code=xyz"));
  assert.match(unbound.headers.get("location") || "", /verification=mismatch$/);
});

test("drafts and cover uploads require sign-in", async () => {
  const drafts = await import("../app/api/v1/host/drafts/route");
  const upload = await import("../app/api/v1/uploads/cover/route");
  assert.equal((await drafts.GET(new NextRequest("http://localhost/api/v1/host/drafts"))).status, 401);
  assert.equal((await upload.POST(new NextRequest("http://localhost/api/v1/uploads/cover", { method: "POST" }))).status, 401);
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

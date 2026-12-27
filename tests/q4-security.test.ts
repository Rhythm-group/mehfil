import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { hashLimitKey, normalizeIp, trustedClientIp } from "../server/production/limits";
import { submitGrievance } from "../server/production/grievances";
import {
  checkIn,
  claimFriendInvite,
  editEvent,
  submitReport,
  updateProfile,
} from "../server/production/operations";

const req = (path: string, init: ConstructorParameters<typeof NextRequest>[1] = {}) =>
  new NextRequest(`http://localhost${path}`, init);

function withEnv(vars: Record<string, string | undefined>, fn: () => void | Promise<void>) {
  const prev = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
  for (const [k, v] of Object.entries(vars)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  const done = () => {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  };
  try {
    const out = fn();
    if (out && typeof (out as Promise<void>).then === "function") {
      return (out as Promise<void>).finally(done);
    }
    done();
  } catch (error) {
    done();
    throw error;
  }
}

function makeFakeQueryDb(handlers: {
  rpc?: (name: string, args: Record<string, unknown>) => { data: any; error: any };
  select?: (table: string, filters: Array<[string, unknown]>) => { data: any; error: any };
  insert?: (table: string, row: Record<string, unknown>) => { data: any; error: any };
  update?: (table: string, row: Record<string, unknown>, filters: Array<[string, unknown]>) => { data: any; error: any };
}) {
  const calls: Array<{ kind: string; target: string; payload?: unknown; filters?: Array<[string, unknown]> }> = [];
  const db = {
    rpc: async (name: string, args: Record<string, unknown>) => {
      calls.push({ kind: "rpc", target: name, payload: args });
      return handlers.rpc ? handlers.rpc(name, args) : { data: true, error: null };
    },
    from: (table: string) => {
      const filters: Array<[string, unknown]> = [];
      let op: "select" | "insert" | "update" = "select";
      let payload: Record<string, unknown> | undefined;
      const run = () => {
        calls.push({ kind: op, target: table, payload, filters: [...filters] });
        if (op === "insert") return handlers.insert ? handlers.insert(table, payload || {}) : { data: { id: "row-1", status: "pending", created_at: "2026-12-27T00:00:00Z" }, error: null };
        if (op === "update") return handlers.update ? handlers.update(table, payload || {}, filters) : { data: null, error: null };
        return handlers.select ? handlers.select(table, filters) : { data: null, error: null };
      };
      const chain: any = {
        select: () => chain,
        insert: (row: Record<string, unknown>) => { op = "insert"; payload = row; return chain; },
        update: (row: Record<string, unknown>) => { op = "update"; payload = row; return chain; },
        eq: (col: string, val: unknown) => { filters.push([col, val]); return chain; },
        maybeSingle: async () => run(),
        single: async () => run(),
      };
      return chain;
    },
  };
  return { db, calls };
}

test("normalizeIp, trustedClientIp, and hashLimitKey handle proxy headers and fail closed", () => {
  assert.equal(normalizeIp("203.0.113.10"), "203.0.113.10");
  assert.equal(normalizeIp("::ffff:203.0.113.10"), "203.0.113.10");
  assert.equal(normalizeIp("0:0:0:0:0:ffff:203.0.113.10"), "203.0.113.10");
  assert.equal(normalizeIp("::ffff:cb00:710a"), "203.0.113.10", "hex IPv4-mapped IPv6 maps to IPv4");
  assert.equal(normalizeIp("0:0:0:0:0:ffff:cb00:710a"), "203.0.113.10");
  assert.equal(
    normalizeIp("2001:0db8:85a3:0001:aaaa:bbbb:cccc:dddd"),
    "2001:0db8:85a3:0001::/64",
  );
  assert.equal(
    normalizeIp("2001:db8:85a3:1::99"),
    "2001:0db8:85a3:0001::/64",
    "rotating IPv6 IIDs within one /64 share a bucket",
  );
  assert.equal(normalizeIp("not-an-ip"), null);

  withEnv({ VERCEL: undefined }, () => {
    const spoofed = req("/api/v1/grievances", {
      method: "POST",
      headers: { "x-forwarded-for": "198.51.100.1, 203.0.113.9" },
    });
    assert.equal(trustedClientIp(spoofed), "203.0.113.9", "uses rightmost valid IP off Vercel");
    const withReal = req("/api/v1/grievances", {
      method: "POST",
      headers: { "x-real-ip": "203.0.113.20", "x-forwarded-for": "198.51.100.1" },
    });
    assert.equal(trustedClientIp(withReal), "203.0.113.20");
    assert.equal(trustedClientIp(req("/api/v1/grievances", { method: "POST" })), null);
  });

  withEnv({ VERCEL: "1" }, () => {
    const vercelReq = req("/api/v1/grievances", {
      method: "POST",
      headers: {
        "x-vercel-forwarded-for": "203.0.113.77, 10.0.0.1",
        "x-forwarded-for": "198.51.100.5",
      },
    });
    assert.equal(trustedClientIp(vercelReq), "203.0.113.77");
  });

  withEnv({ MEHFIL_EMAIL_SECRET: "test-hmac-secret", SUPABASE_SERVICE_ROLE_KEY: undefined }, () => {
    const h1 = hashLimitKey("grievance_ip", "203.0.113.10");
    const h2 = hashLimitKey("grievance_ip", "203.0.113.10");
    const h3 = hashLimitKey("grievance_email", "203.0.113.10");
    assert.equal(h1, h2);
    assert.notEqual(h1, h3);
    assert.equal(h1.length, 64);
    assert.ok(!h1.includes("203.0.113.10"));
  });

  withEnv({ MEHFIL_EMAIL_SECRET: undefined, SUPABASE_SERVICE_ROLE_KEY: undefined }, () => {
    assert.throws(() => hashLimitKey("grievance_ip", "203.0.113.10"), /Production database is not configured/);
  });
});

test("submitGrievance enforces origin, payload size, pre-parse IP limit, fallback bucket, and atomic email limit", async () => {
  await withEnv({ MEHFIL_EMAIL_SECRET: "grievance-test-secret", VERCEL: undefined }, async () => {
    const validBody = JSON.stringify({
      name: "Aanya Rao",
      email: "Aanya@Example.com",
      kind: "safety",
      details: "This is a detailed safety concern exceeding thirty characters.",
    });

    // Origin mismatch fails before DB work.
    const badOrigin = makeFakeQueryDb({});
    assert.equal((await submitGrievance(req("/api/v1/grievances", {
      method: "POST",
      headers: { origin: "https://evil.example", "content-type": "application/json" },
      body: validBody,
    }), badOrigin.db)).status, 403);
    assert.equal(badOrigin.calls.length, 0);

    // Oversized content-length rejected before DB work.
    const bigHeader = makeFakeQueryDb({});
    assert.equal((await submitGrievance(req("/api/v1/grievances", {
      method: "POST",
      headers: { "content-length": "20000", "content-type": "application/json" },
      body: "{}",
    }), bigHeader.db)).status, 413);
    assert.equal(bigHeader.calls.length, 0);

    // IP limit blocks before parsing malformed JSON or inserting into grievances.
    const ipBlocked = makeFakeQueryDb({
      rpc: (name, args) => name === "mehfil_take_keyed_action" && args.p_bucket === "grievance_ip"
        ? { data: false, error: null }
        : { data: true, error: null },
    });
    assert.equal((await submitGrievance(req("/api/v1/grievances", {
      method: "POST",
      headers: { "x-real-ip": "203.0.113.10", "content-type": "application/json" },
      body: "{not-json",
    }), ipBlocked.db)).status, 429);
    assert.ok(ipBlocked.calls.every((c) => c.kind === "rpc"));

    // Missing IP header falls back to shared "unknown" bucket (never bypassed).
    const noIp = makeFakeQueryDb({
      rpc: (_name, args) => ({ data: args.p_key_hash !== hashLimitKey("grievance_ip", "unknown"), error: null }),
    });
    assert.equal((await submitGrievance(req("/api/v1/grievances", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: validBody,
    }), noIp.db)).status, 429);

    // Chunked / unannounced oversized body returns 413.
    const bigBody = makeFakeQueryDb({});
    assert.equal((await submitGrievance(req("/api/v1/grievances", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ details: "x".repeat(17_000) }),
    }), bigBody.db)).status, 413);

    // Malformed JSON returns 400.
    const badJson = makeFakeQueryDb({});
    assert.equal((await submitGrievance(req("/api/v1/grievances", {
      method: "POST",
      headers: { "x-real-ip": "203.0.113.11", "content-type": "application/json" },
      body: "{bad",
    }), badJson.db)).status, 400);

    // Atomic daily IP cap returns 429 without inserting.
    const dailyIpBlocked = makeFakeQueryDb({
      rpc: (_name, args) => ({ data: args.p_bucket !== "grievance_ip_day", error: null }),
    });
    assert.equal((await submitGrievance(req("/api/v1/grievances", {
      method: "POST",
      headers: { "x-real-ip": "203.0.113.14", "content-type": "application/json" },
      body: validBody,
    }), dailyIpBlocked.db)).status, 429);
    assert.ok(!dailyIpBlocked.calls.some((c) => c.kind === "insert"));

    // Atomic email cap returns 429 without inserting.
    const emailBlocked = makeFakeQueryDb({
      rpc: (_name, args) => ({ data: args.p_bucket !== "grievance_email", error: null }),
    });
    assert.equal((await submitGrievance(req("/api/v1/grievances", {
      method: "POST",
      headers: { "x-real-ip": "203.0.113.12", "content-type": "application/json" },
      body: validBody,
    }), emailBlocked.db)).status, 429);
    assert.ok(!emailBlocked.calls.some((c) => c.kind === "insert"));

    // Happy path inserts lowercased email and returns 201.
    const okDb = makeFakeQueryDb({
      insert: (_table, row) => ({ data: { id: "grv-1", email: row.complainant_email }, error: null }),
    });
    const res = await submitGrievance(req("/api/v1/grievances", {
      method: "POST",
      headers: { "x-real-ip": "203.0.113.13", "content-type": "application/json" },
      body: validBody,
    }), okDb.db);
    assert.equal(res.status, 201);
    const inserted = okDb.calls.find((c) => c.kind === "insert");
    assert.equal((inserted?.payload as any)?.complainant_email, "aanya@example.com");
  });
});

test("updateProfile canonicalizes email, skips quota on case-only no-ops, rate limits changes/recipients, and fails closed", async () => {
  const baseProfile = {
    id: "u1", phone: "+919000000001", name: "Aanya Rao", email: "aanya@example.com",
    verified: true, host_verified: false, email_verified_at: "2026-12-01T00:00:00Z",
    email_prefs: { updates: true, reminders: true, hostAlerts: true, followedHosts: true },
  };
  let actionCalls = 0;
  let keyedCalls = 0;
  let sentEmails = 0;
  const { db, calls } = makeFakeQueryDb({
    update: (_t, row) => ({ data: { ...baseProfile, ...row }, error: null }),
  });
  const baseDeps = {
    db: () => db,
    currentUser: async () => ({ id: "u1", phone: "+919000000001" }),
    ensureProfile: async () => baseProfile,
    emailEnabled: () => true,
    sendVerificationEmail: async () => { sentEmails++; },
    takeAction: async () => { actionCalls++; },
    takeKeyedAction: async () => { keyedCalls++; },
  };

  // Case-only no-op neither consumes quota nor updates DB nor sends email.
  const noop = await updateProfile(req("/api/v1/users/me", {
    method: "PATCH", body: JSON.stringify({ email: "AANYA@Example.com" }),
  }), baseDeps);
  assert.equal(noop.status, 200);
  assert.equal(actionCalls, 0);
  assert.equal(keyedCalls, 0);
  assert.equal(sentEmails, 0);
  assert.equal(calls.filter((c) => c.kind === "update").length, 0);

  // Valid email paired with an invalid sibling field fails 400 without consuming quota.
  const invalidSibling = await updateProfile(req("/api/v1/users/me", {
    method: "PATCH", body: JSON.stringify({ email: "new@example.com", dob: "not-a-date" }),
  }), baseDeps);
  assert.equal(invalidSibling.status, 400);
  assert.equal(actionCalls, 0);
  assert.equal(keyedCalls, 0);
  assert.equal(sentEmails, 0);

  // Per-account limit blocks update and outbound email.
  const accountLimited = await updateProfile(req("/api/v1/users/me", {
    method: "PATCH", body: JSON.stringify({ email: "new@example.com" }),
  }), {
    ...baseDeps,
    takeAction: async () => { throw new (await import("../server/production/config")).ApiFailure("Too many changes", 429); },
  });
  assert.equal(accountLimited.status, 429);
  assert.equal(calls.filter((c) => c.kind === "update").length, 0);
  assert.equal(sentEmails, 0);

  // Per-recipient limit blocks update when email delivery is enabled.
  const recipientLimited = await updateProfile(req("/api/v1/users/me", {
    method: "PATCH", body: JSON.stringify({ email: "victim@example.com" }),
  }), {
    ...baseDeps,
    takeKeyedAction: async () => { throw new (await import("../server/production/config")).ApiFailure("Recipient limited", 429); },
  });
  assert.equal(recipientLimited.status, 429);
  assert.equal(calls.filter((c) => c.kind === "update").length, 0);

  // Limiter DB failure fails closed (503).
  const limiterDown = await updateProfile(req("/api/v1/users/me", {
    method: "PATCH", body: JSON.stringify({ email: "new@example.com" }),
  }), {
    ...baseDeps,
    takeAction: async () => { throw new Error("limiter outage"); },
  });
  assert.equal(limiterDown.status, 503);
  assert.equal(calls.filter((c) => c.kind === "update").length, 0);

  // Happy path stores lowercased email and sends verification.
  actionCalls = 0;
  keyedCalls = 0;
  sentEmails = 0;
  const updated = await updateProfile(req("/api/v1/users/me", {
    method: "PATCH", body: JSON.stringify({ email: "NewUser@Example.com" }),
  }), baseDeps);
  assert.equal(updated.status, 200);
  assert.equal((calls.find((c) => c.kind === "update")?.payload as any)?.email, "newuser@example.com");
  assert.equal(actionCalls, 1);
  assert.equal(keyedCalls, 1);
  assert.equal(sentEmails, 1);
});

test("submitReport validates event id format, checks quota before lookup, rejects missing events with 404, and accepts published/cancelled", async () => {
  const { ApiFailure } = await import("../server/production/config");
  const events: Record<string, { id: string; status: string } | null> = {
    "ev-live": { id: "ev-live", status: "published" },
    "ev-cancelled": { id: "ev-cancelled", status: "cancelled" },
    "ev-bad": { id: "ev-bad", status: "draft" },
  };
  let quotaCalls = 0;
  const { db, calls } = makeFakeQueryDb({
    select: (table, filters) => {
      if (table === "events") return { data: events[String(filters[0]?.[1])] ?? null, error: null };
      return { data: null, error: null };
    },
  });
  const deps = {
    db: () => db,
    currentUser: async () => ({ id: "u1", phone: "+919000000001" }),
    takeAction: async () => { quotaCalls++; },
  };

  // Malformed event ID returns 404 without burning quota or hitting DB.
  assert.equal((await submitReport(req("/api/v1/events/x/reports", {
    method: "POST", body: JSON.stringify({ reason: "Concern" }),
  }), "bad,id)", deps)).status, 404);
  assert.equal(quotaCalls, 0);
  assert.equal(calls.length, 0);

  // Missing and non-reportable status both return uniform 404 without inserting.
  for (const eventId of ["ev-missing", "ev-bad"]) {
    const res = await submitReport(req(`/api/v1/events/${eventId}/reports`, {
      method: "POST", body: JSON.stringify({ reason: "Concern" }),
    }), eventId, deps);
    assert.equal(res.status, 404);
    assert.equal((await res.json()).error, "Event not found");
  }
  assert.equal(calls.filter((c) => c.kind === "insert").length, 0);

  // Quota denial runs before event lookup (prevents unthrottled existence probing).
  const callsBefore = calls.length;
  const throttled = await submitReport(req("/api/v1/events/ev-live/reports", {
    method: "POST", body: JSON.stringify({ reason: "Concern" }),
  }), "ev-live", {
    ...deps,
    takeAction: async () => { throw new ApiFailure("Limited", 429); },
  });
  assert.equal(throttled.status, 429);
  assert.equal(calls.length, callsBefore);

  // Both published and cancelled gatherings accept reports.
  for (const eventId of ["ev-live", "ev-cancelled"]) {
    const res = await submitReport(req(`/api/v1/events/${eventId}/reports`, {
      method: "POST", body: JSON.stringify({ reason: "Safety concern" }),
    }), eventId, deps);
    assert.equal(res.status, 201);
  }
  assert.equal(calls.filter((c) => c.kind === "insert").length, 2);
});

test("editEvent rejects unverified or revoked hosts before parsing or mutating", async () => {
  const { db, calls } = makeFakeQueryDb({
    select: () => ({
      data: {
        id: "ev-1", title: "Board games", category: "Games", area: "Kothrud", city: "Pune",
        date: "2099-01-01", time: "18:00", end_time: "20:00", capacity: 6, host_id: "h1",
        description: "Play games together.", rules: "Be kind.", address: "12 MG Road",
        color: "orange", symbol: "dice", join_mode: "open", status: "published",
      },
      error: null,
    }),
  });
  const body = JSON.stringify({
    title: "Board games", category: "Games", area: "Kothrud", city: "Pune",
    date: "2099-01-01", time: "18:00", end: "20:00", capacity: 6,
    description: "Play games together.", rules: "Be kind.", address: "12 MG Road",
    color: "orange", symbol: "dice", joinMode: "open",
  });
  let rpcCalled = false;
  for (const hostVerified of [false, null, undefined, "true"]) {
    const res = await editEvent(req("/api/v1/events/ev-1", { method: "PATCH", body: "{not-parsed" }), "ev-1", {
      db: () => db,
      currentUser: async () => ({ id: "h1", phone: "+919000000001" }),
      ensureProfile: async () => ({ id: "h1", host_verified: hostVerified }),
      rpc: async () => { rpcCalled = true; return { changed: [], told: 0 }; },
    });
    assert.equal(res.status, 403);
  }
  assert.equal(rpcCalled, false);
  assert.equal(calls.length, 0);

  const okRes = await editEvent(req("/api/v1/events/ev-1", { method: "PATCH", body }), "ev-1", {
    db: () => db,
    currentUser: async () => ({ id: "h1", phone: "+919000000001" }),
    ensureProfile: async () => ({ id: "h1", host_verified: true }),
    hostCanTakePayments: async () => true,
    sendQueuedSoon: () => undefined,
    rpc: async (name) => {
      assert.equal(name, "mehfil_edit_event");
      rpcCalled = true;
      return { changed: ["when"], told: 2 };
    },
  });
  assert.equal(okRes.status, 200);
  assert.equal(rpcCalled, true);
});

test("checkIn routes requestId through mehfil_check_in_request without pre-querying requests", async () => {
  const { ApiFailure } = await import("../server/production/config");
  const { db, calls } = makeFakeQueryDb({});
  const rpcCalls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const deps = {
    db: () => db,
    currentUser: async () => ({ id: "caller-1", phone: "+919000000001" }),
    rpc: async (name: string, args: Record<string, unknown>) => {
      rpcCalls.push({ name, args });
      if (args.p_host_id === "caller-1" && name === "mehfil_check_in_request") {
        throw new ApiFailure("Only the host may check in", 403);
      }
      return { user_id: "guest-1", checked_in_at: "2026-12-27T12:00:00Z" };
    },
  };

  const denied = await checkIn(req("/api/v1/organizer/check-in", {
    method: "POST", body: JSON.stringify({ eventId: "ev-other", requestId: "req-real" }),
  }), deps);
  assert.equal(denied.status, 403);
  assert.equal((await denied.json()).error, "Only the host may check in");
  assert.equal(calls.length, 0, "never queries public.requests from Node before host check");
  assert.equal(rpcCalls[0].name, "mehfil_check_in_request");

  const qrOk = await checkIn(req("/api/v1/organizer/check-in", {
    method: "POST", body: JSON.stringify({ eventId: "ev-1", qrToken: "tok-123" }),
  }), deps);
  assert.equal(qrOk.status, 200);
  assert.equal(rpcCalls[1].name, "mehfil_check_in");

  const badJson = await checkIn(req("/api/v1/organizer/check-in", {
    method: "POST", body: "null",
  }), deps);
  assert.equal(badJson.status, 400);
});

test("claimFriendInvite enforces confirmEligibility, uniform host/inviter block denial, optional empty body, and dead-invite rejection", async () => {
  const token = "a".repeat(40);
  let inviteRow: any = null;
  let blockedIds = new Set<string>();
  let rpcCalls = 0;
  const { db } = makeFakeQueryDb({
    select: (table) => table === "requests" ? { data: inviteRow, error: null } : { data: null, error: null },
  });
  const deps = {
    db: () => db,
    currentUser: async () => ({ id: "friend-1", phone: "+919000000002" }),
    ensureProfile: async () => ({ id: "friend-1", name: "Riya Sen", email: "riya@example.com", dob: "2000-01-01" }),
    blockedBetween: async (_a: string, b: string) => blockedIds.has(b),
    sendQueuedSoon: () => undefined,
    rpc: async (name: string) => {
      assert.equal(name, "mehfil_claim_friend");
      rpcCalls++;
      return { id: "r-friend", event_id: "ev-1", user_id: "friend-1", note: "Coming as a friend", status: "approved", token: "pass-1", checked_in: false };
    },
  };

  // Dead / already-used invite returns 404 even when event object is absent.
  inviteRow = { user_id: "inviter-1", status: "cancelled", seats: 2, event: { id: "ev-1", host_id: "host-1", date: "2099-01-01" } };
  assert.equal((await claimFriendInvite(req(`/api/v1/friend-invites/${token}/claim`, { method: "POST" }), token, deps)).status, 404);

  // Restricted event requires explicit confirmEligibility === true.
  inviteRow = {
    user_id: "inviter-1", status: "approved", seats: 2,
    event: { id: "ev-1", host_id: "host-1", date: "2099-01-01", min_age: 18, adults_only: true, students_only: true, women_only: false },
  };
  assert.equal((await claimFriendInvite(req(`/api/v1/friend-invites/${token}/claim`, { method: "POST" }), token, deps)).status, 400);
  assert.equal((await claimFriendInvite(req(`/api/v1/friend-invites/${token}/claim`, { method: "POST", body: JSON.stringify({ confirmEligibility: "true" }) }), token, deps)).status, 400);
  assert.equal((await claimFriendInvite(req(`/api/v1/friend-invites/${token}/claim`, { method: "POST", body: "{bad" }), token, deps)).status, 400);

  // Host block and inviter block return the exact same 403 error message.
  blockedIds = new Set(["host-1"]);
  const hostBlocked = await claimFriendInvite(req(`/api/v1/friend-invites/${token}/claim`, {
    method: "POST", body: JSON.stringify({ confirmEligibility: true }),
  }), token, deps);
  blockedIds = new Set(["inviter-1"]);
  const inviterBlocked = await claimFriendInvite(req(`/api/v1/friend-invites/${token}/claim`, {
    method: "POST", body: JSON.stringify({ confirmEligibility: true }),
  }), token, deps);
  assert.equal(hostBlocked.status, 403);
  assert.equal(inviterBlocked.status, 403);
  assert.equal((await hostBlocked.json()).error, (await inviterBlocked.json()).error);
  assert.equal(rpcCalls, 0);

  // Valid restricted claim with confirmEligibility: true succeeds.
  blockedIds = new Set();
  const okRestricted = await claimFriendInvite(req(`/api/v1/friend-invites/${token}/claim`, {
    method: "POST", body: JSON.stringify({ confirmEligibility: true }),
  }), token, deps);
  assert.equal(okRestricted.status, 200);
  assert.equal(rpcCalls, 1);

  // Unrestricted invite allows empty POST body.
  inviteRow = {
    user_id: "inviter-1", status: "approved", seats: 2,
    event: { id: "ev-1", host_id: "host-1", date: "2099-01-01", min_age: null, adults_only: false, students_only: false, women_only: false },
  };
  const okEmpty = await claimFriendInvite(req(`/api/v1/friend-invites/${token}/claim`, { method: "POST" }), token, deps);
  assert.equal(okEmpty.status, 200);
  assert.equal(rpcCalls, 2);
});

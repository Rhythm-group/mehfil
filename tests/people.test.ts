import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { withStop } from "../lib/formatters";

type Init = ConstructorParameters<typeof NextRequest>[1];
const req = (path: string, init: Init = {}) => new NextRequest(`http://localhost${path}`, init);
const params = <T extends object>(value: T) => ({ params: Promise.resolve(value) });

test("following, blocking, reporting and photos require sign-in", async () => {
  const follow = await import("../app/api/v1/people/[id]/follow/route");
  const block = await import("../app/api/v1/people/[id]/block/route");
  const report = await import("../app/api/v1/people/[id]/report/route");
  const avatar = await import("../app/api/v1/uploads/avatar/route");
  const p = params({ id: "host-1" });
  assert.equal((await follow.POST(req("/api/v1/people/host-1/follow", { method: "POST" }), p)).status, 401);
  assert.equal((await follow.DELETE(req("/api/v1/people/host-1/follow", { method: "DELETE" }), p)).status, 401);
  assert.equal((await block.POST(req("/api/v1/people/host-1/block", { method: "POST" }), p)).status, 401);
  assert.equal((await block.DELETE(req("/api/v1/people/host-1/block", { method: "DELETE" }), p)).status, 401);
  assert.equal((await report.POST(req("/api/v1/people/host-1/report", { method: "POST", body: "{}" }), p)).status, 401);
  assert.equal((await avatar.POST(req("/api/v1/uploads/avatar", { method: "POST" }))).status, 401);
  assert.equal((await avatar.DELETE(req("/api/v1/uploads/avatar", { method: "DELETE" }))).status, 401);
});

test("a profile with a malformed id is not found, without touching the database", async () => {
  const person = await import("../app/api/v1/people/[id]/route");
  assert.equal((await person.GET(req("/api/v1/people/x"), params({ id: "a,b),or(" }))).status, 404);
});

test("+1 invites: bad codes are refused before any database work, and claiming or dropping needs sign-in", async () => {
  const preview = await import("../app/api/v1/friend-invites/[token]/route");
  const claim = await import("../app/api/v1/friend-invites/[token]/claim/route");
  const drop = await import("../app/api/v1/events/[id]/friend/remove/route");
  assert.equal((await preview.GET(new Request("http://localhost/api/v1/friend-invites/nope"), params({ token: "nope" }))).status, 404);
  assert.equal((await claim.POST(req("/api/v1/friend-invites/x/claim", { method: "POST" }), params({ token: "a".repeat(40) }))).status, 401);
  assert.equal((await drop.POST(req("/api/v1/events/e1/friend/remove", { method: "POST" }), params({ id: "e1" }))).status, 401);
});

test("sentences after a name ending in an initial get one full stop", () => {
  assert.equal(withStop("You blocked Kabir S."), "You blocked Kabir S.");
  assert.equal(withStop("You unblocked Mira"), "You unblocked Mira.");
  assert.equal(withStop("Done!"), "Done!");
});

test("editing a gathering, downloading data and deleting an account require sign-in", async () => {
  const eventRoute = await import("../app/api/v1/events/[id]/route");
  const exportRoute = await import("../app/api/v1/users/me/export/route");
  const deleteRoute = await import("../app/api/v1/users/me/delete/route");
  assert.equal((await eventRoute.PATCH(req("/api/v1/events/e1", { method: "PATCH", body: "{}" }), params({ id: "e1" }))).status, 401);
  assert.equal((await exportRoute.GET(req("/api/v1/users/me/export"))).status, 401);
  assert.equal((await deleteRoute.POST(req("/api/v1/users/me/delete", { method: "POST", body: '{"confirm":"DELETE"}' }))).status, 401);
});

test("a change notice says what changed and what it was before", async () => {
  const { noticeCopy } = await import("../lib/notification-copy");
  const copy = noticeCopy("gathering_changed", {
    eventTitle: "Chess evening", eventDate: "2026-12-31", eventTime: "19:00", area: "Baner", city: "Pune",
    changed: ["when", "where"], previousDate: "2026-12-31", previousTime: "18:00", previousArea: "Kothrud", previousCity: "Pune",
  });
  assert.equal(copy.title, "Chess evening has changed");
  assert.match(copy.body, /now on Thu, 31 Dec at 7 pm IST \(was Thu, 31 Dec at 6 pm\)/);
  assert.match(copy.body, /now in Baner, Pune \(was Kothrud, Pune\)\. The exact address appears in Mehfil on the day\./);
  assert.match(copy.body, /Your place is kept/);
  const timeOnly = noticeCopy("gathering_changed", { eventTitle: "Chess", eventDate: "2026-12-31", eventTime: "19:00", changed: ["when"] });
  assert.doesNotMatch(timeOnly.body, /now in/);
});

test("the daily clean-up deletes only cover photos no gathering or draft uses, and only after two days", async () => {
  const { removeUnusedCovers } = await import("../server/production/maintenance");
  const base = "https://x.supabase.co/storage/v1/object/public/event-covers/";
  const now = Date.parse("2026-12-26T00:00:00Z");
  const old = new Date(now - 3 * 86400_000).toISOString();
  const fresh = new Date(now - 3600_000).toISOString();
  const files: Record<string, Array<{ name: string; created_at: string }>> = {
    host1: [
      { name: "live.png", created_at: old }, { name: "live-thumb.jpg", created_at: old },        // a published gathering's cover
      { name: "draft.jpg", created_at: old },                                                   // a draft's cover
      { name: "replaced.jpg", created_at: old }, { name: "replaced-thumb.jpg", created_at: old }, // nobody uses it
      { name: "just-uploaded.jpg", created_at: fresh },                                         // too new to judge
    ],
  };
  const removed: string[] = [];
  const result = (data: unknown) => ({ data, error: null });
  const db = {
    from: (table: string) => ({
      select: () => table === "events"
        ? { not: async () => result([{ photo_url: `${base}host1/live.png` }]) }
        : Promise.resolve(result([{ data: { photo: `${base}host1/draft.jpg` } }, { data: {} }])),
    }),
    storage: {
      from: () => ({
        list: async (folder: string) => result(folder ? files[folder] : [{ name: "host1" }]),
        remove: async (paths: string[]) => { removed.push(...paths); return result(null); },
      }),
    },
  };
  const count = await removeUnusedCovers(db as never, now);
  assert.equal(count, 2);
  assert.deepEqual(removed.sort(), ["host1/replaced-thumb.jpg", "host1/replaced.jpg"]);
});

test("the daily clean-up route needs the schedule's secret", async () => {
  const route = await import("../app/api/v1/maintenance/route");
  const saved = process.env.MEHFIL_CRON_SECRET;
  process.env.MEHFIL_CRON_SECRET = "cron-secret-value";
  try {
    assert.equal((await route.POST(req("/api/v1/maintenance/", { method: "POST", headers: { authorization: "Bearer wrong-secret-val" } }))).status, 401);
    assert.equal((await route.POST(req("/api/v1/maintenance/", { method: "POST" }))).status, 401);
  } finally { if (saved === undefined) delete process.env.MEHFIL_CRON_SECRET; else process.env.MEHFIL_CRON_SECRET = saved; }
});

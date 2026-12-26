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

type FakeFile = { name: string; id?: string | null; created_at?: string | null };
type FakeDbOptions = {
  events?: Array<{ id: string; photo_url: string | null }>;
  drafts?: Array<{ id: string; photo: string | null }>;
  users?: Array<{ id: string; avatar_url: string | null }>;
  maxRows?: number;
  buckets?: Record<string, { root: FakeFile[]; folders: Record<string, FakeFile[]> }>;
  maxStorageRows?: number;
  onTablePage?: (table: string, lastId: string | null) => { data?: unknown[]; error?: { message: string } } | null;
  onList?: (bucket: string, prefix: string, options: { limit?: number; offset?: number; sortBy?: { column: string; order: string } }) => { data?: FakeFile[]; error?: { message: string } } | null;
  onRemove?: (bucket: string, paths: string[]) => { error: { message: string } } | null;
  ignoreGt?: boolean;
};

function makeMaintenanceDb(options: FakeDbOptions) {
  const removed: Array<{ bucket: string; path: string }> = [];
  const listCalls: Array<{ bucket: string; prefix: string; offset?: number; sortBy?: { column: string; order: string } }> = [];
  const tables: Record<string, Array<{ id: string; [k: string]: unknown }>> = {
    events: (options.events || []).filter((r) => r.photo_url !== null),
    event_drafts: (options.drafts || []).filter((r) => r.photo !== null),
    users: (options.users || []).filter((r) => r.avatar_url !== null),
  };
  const db = {
    from: (table: string) => {
      let lastId: string | null = null;
      let pageLimit = 1000;
      const run = () => {
        const override = options.onTablePage?.(table, lastId);
        if (override) return Promise.resolve({ data: override.data ?? null, error: override.error ?? null });
        const sorted = [...(tables[table] || [])].sort((a, b) => a.id.localeCompare(b.id));
        const filtered = lastId !== null && !options.ignoreGt ? sorted.filter((r) => r.id.localeCompare(lastId!) > 0) : sorted;
        const cap = Math.min(pageLimit, options.maxRows ?? pageLimit);
        return Promise.resolve({ data: filtered.slice(0, cap), error: null });
      };
      const chain: any = {
        select: () => chain,
        not: () => chain,
        order: () => chain,
        limit: (n: number) => { pageLimit = n; return chain; },
        gt: (_col: string, val: string) => { lastId = val; return chain; },
        then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => run().then(resolve, reject),
      };
      return chain;
    },
    storage: {
      from: (bucket: string) => ({
        list: async (prefix: string, listOpts: { limit?: number; offset?: number; sortBy?: { column: string; order: string } } = {}) => {
          listCalls.push({ bucket, prefix, offset: listOpts.offset, sortBy: listOpts.sortBy });
          const override = options.onList?.(bucket, prefix, listOpts);
          if (override) return { data: override.data ?? null, error: override.error ?? null };
          const spec = options.buckets?.[bucket] || { root: [], folders: {} };
          const source = prefix ? (spec.folders[prefix] || []) : spec.root;
          const ordered = listOpts.sortBy?.column === "name"
            ? [...source].sort((a, b) => a.name.localeCompare(b.name) * (listOpts.sortBy?.order === "desc" ? -1 : 1))
            : source;
          const start = listOpts.offset || 0;
          const cap = Math.min(listOpts.limit ?? 100, options.maxStorageRows ?? (listOpts.limit ?? 100));
          return { data: ordered.slice(start, start + cap), error: null };
        },
        remove: async (paths: string[]) => {
          const override = options.onRemove?.(bucket, paths);
          if (override) return { data: null, error: override.error };
          const spec = options.buckets?.[bucket];
          if (spec) {
            const drop = new Set(paths);
            spec.root = spec.root.filter((f) => !drop.has(f.name));
            for (const folder of Object.keys(spec.folders)) {
              spec.folders[folder] = spec.folders[folder].filter((f) => !drop.has(`${folder}/${f.name}`));
            }
          }
          for (const path of paths) removed.push({ bucket, path });
          return { data: null, error: null };
        },
      }),
    },
  };
  return { db, removed, listCalls };
}

test("the daily clean-up deletes only cover photos no gathering or draft uses, and only after two days", async () => {
  const { removeUnusedCovers } = await import("../server/production/maintenance");
  const base = "https://x.supabase.co/storage/v1/object/public/event-covers/";
  const now = Date.parse("2026-12-26T00:00:00Z");
  const old = new Date(now - 3 * 86400_000).toISOString();
  const fresh = new Date(now - 3600_000).toISOString();
  const { db, removed } = makeMaintenanceDb({
    events: [{ id: "e-1", photo_url: `${base}host1/live.png` }],
    drafts: [{ id: "d-1", photo: `${base}host1/draft.jpg` }, { id: "d-2", photo: null }],
    buckets: {
      "event-covers": {
        root: [{ name: "host1", id: null, created_at: null }],
        folders: {
          host1: [
            { name: "live.png", id: "1", created_at: old }, { name: "live-thumb.jpg", id: "2", created_at: old },
            { name: "draft.jpg", id: "3", created_at: old },
            { name: "replaced.jpg", id: "4", created_at: old }, { name: "replaced-thumb.jpg", id: "5", created_at: old },
            { name: "just-uploaded.jpg", id: "6", created_at: fresh },
          ],
        },
      },
    },
  });
  const count = await removeUnusedCovers(db as never, now);
  assert.equal(count, 2);
  assert.deepEqual(removed.map((r) => r.path).sort(), ["host1/replaced-thumb.jpg", "host1/replaced.jpg"]);
});

test("storage clean-up paginates past 1,000 events, drafts and storage entries even under a lowered server row cap", async () => {
  const { removeUnusedCovers } = await import("../server/production/maintenance");
  const base = "https://x.supabase.co/storage/v1/object/public/event-covers/";
  const now = Date.parse("2026-12-26T00:00:00Z");
  const old = new Date(now - 5 * 86400_000).toISOString();
  const events = Array.from({ length: 1050 }, (_, i) => ({
    id: `e-${String(i).padStart(4, "0")}`,
    photo_url: `${base}host1/ev-${i}.jpg`,
  }));
  const drafts = Array.from({ length: 1050 }, (_, i) => ({
    id: `d-${String(i).padStart(4, "0")}`,
    photo: `${base}host2/dr-${i}.png`,
  }));
  const folderFiles: FakeFile[] = [
    ...events.map((e, i) => ({ name: `ev-${i}.jpg`, id: `ef-${i}`, created_at: old })),
    { name: "ev-1049-thumb.jpg", id: "ef-thumb", created_at: old },
    { name: "orphan-old.jpg", id: "ef-orphan", created_at: old },
  ];
  const { db, removed, listCalls } = makeMaintenanceDb({
    events,
    drafts,
    maxRows: 100, // Stricter than DB_PAGE_SIZE=500 and default 1000.
    maxStorageRows: 100, // Stricter than STORAGE_PAGE_SIZE=1000.
    buckets: {
      "event-covers": {
        root: [{ name: "host1", id: null, created_at: null }, { name: "host2", id: null, created_at: null }],
        folders: {
          host1: folderFiles,
          host2: [{ name: "dr-1049.png", id: "df-last", created_at: old }, { name: "dr-1049-thumb.jpg", id: "df-thumb", created_at: old }],
        },
      },
    },
  });
  const count = await removeUnusedCovers(db as never, now);
  assert.equal(count, 1);
  assert.deepEqual(removed, [{ bucket: "event-covers", path: "host1/orphan-old.jpg" }]);
  assert.ok(listCalls.every((c) => c.sortBy?.column === "name" && c.sortBy?.order === "asc"));
  assert.ok(listCalls.filter((c) => c.prefix === "host1").length > 10);
});

test("storage clean-up strips query/fragment and fails closed on malformed URLs or reference page errors", async () => {
  const { removeUnusedCovers } = await import("../server/production/maintenance");
  const base = "https://x.supabase.co/storage/v1/object/public/event-covers/";
  const now = Date.parse("2026-12-26T00:00:00Z");
  const old = new Date(now - 5 * 86400_000).toISOString();

  // Query string and fragment on a live URL still protect the object.
  const qDb = makeMaintenanceDb({
    events: [{ id: "e-1", photo_url: `${base}host1/live.webp?v=2#top` }],
    buckets: {
      "event-covers": {
        root: [{ name: "host1", id: null, created_at: null }],
        folders: { host1: [{ name: "live.webp", id: "1", created_at: old }, { name: "live-thumb.jpg", id: "2", created_at: old }] },
      },
    },
  });
  assert.equal(await removeUnusedCovers(qDb.db as never, now), 0);
  assert.equal(qDb.removed.length, 0);

  // Malformed percent-encoding aborts before any remove() call.
  const badUrl = makeMaintenanceDb({
    events: [{ id: "e-1", photo_url: `${base}%E0%A4%A.jpg` }],
    buckets: {
      "event-covers": {
        root: [{ name: "host1", id: null, created_at: null }],
        folders: { host1: [{ name: "orphan.jpg", id: "1", created_at: old }] },
      },
    },
  });
  await assert.rejects(() => removeUnusedCovers(badUrl.db as never, now), /Malformed event-covers URL/);
  assert.equal(badUrl.removed.length, 0);

  // Error on page 2 of events aborts before any remove() call.
  const errDb = makeMaintenanceDb({
    events: Array.from({ length: 10 }, (_, i) => ({ id: `e-${i}`, photo_url: `${base}host1/${i}.jpg` })),
    maxRows: 5,
    onTablePage: (table, lastId) => table === "events" && lastId !== null ? { error: { message: "boom" } } : null,
    buckets: {
      "event-covers": {
        root: [{ name: "host1", id: null, created_at: null }],
        folders: { host1: [{ name: "orphan.jpg", id: "1", created_at: old }] },
      },
    },
  });
  await assert.rejects(() => removeUnusedCovers(errDb.db as never, now), /Database operation failed/);
  assert.equal(errDb.removed.length, 0);

  // Non-advancing cursor throws instead of looping infinitely.
  const stuckDb = makeMaintenanceDb({
    events: [{ id: "e-1", photo_url: `${base}host1/a.jpg` }],
    ignoreGt: true,
    buckets: { "event-covers": { root: [], folders: {} } },
  });
  await assert.rejects(() => removeUnusedCovers(stuckDb.db as never, now), /Pagination cursor did not advance/);
});

test("storage clean-up isolates folder list failures, surfaces remove errors, and cleans orphaned avatars", async () => {
  const { removeUnusedCovers, removeUnusedAvatars } = await import("../server/production/maintenance");
  const avatarBase = "https://x.supabase.co/storage/v1/object/public/avatars/";
  const now = Date.parse("2026-12-26T00:00:00Z");
  const old = new Date(now - 5 * 86400_000).toISOString();
  const fresh = new Date(now - 3600_000).toISOString();

  // Folder error skips host-bad, cleans host-good, and rejects so monitoring catches the error.
  const partial = makeMaintenanceDb({
    buckets: {
      "event-covers": {
        root: [{ name: "host-bad", id: null, created_at: null }, { name: "host-good", id: null, created_at: null }],
        folders: {
          "host-bad": [{ name: "orphan.jpg", id: "1", created_at: old }],
          "host-good": [{ name: "orphan.jpg", id: "2", created_at: old }],
        },
      },
    },
    onList: (_bucket, prefix) => prefix === "host-bad" ? { error: { message: "timeout" } } : null,
  });
  await assert.rejects(() => removeUnusedCovers(partial.db as never, now), /1 error/);
  assert.deepEqual(partial.removed, [{ bucket: "event-covers", path: "host-good/orphan.jpg" }]);

  // Remove failure rejects instead of succeeding silently.
  const rmFail = makeMaintenanceDb({
    buckets: {
      "event-covers": {
        root: [{ name: "host1", id: null, created_at: null }],
        folders: { host1: [{ name: "orphan.jpg", id: "1", created_at: old }] },
      },
    },
    onRemove: () => ({ error: { message: "storage unavailable" } }),
  });
  await assert.rejects(() => removeUnusedCovers(rmFail.db as never, now), /1 error/);

  // Orphaned avatars >48h are deleted while live avatars past page 1 and fresh uploads are kept.
  const users = Array.from({ length: 1050 }, (_, i) => ({
    id: `u-${String(i).padStart(4, "0")}`,
    avatar_url: `${avatarBase}u-${i}/live.jpg`,
  }));
  const avDb = makeMaintenanceDb({
    users,
    maxRows: 200,
    buckets: {
      avatars: {
        root: [{ name: "u-1049", id: null, created_at: null }],
        folders: {
          "u-1049": [
            { name: "live.jpg", id: "1", created_at: old },
            { name: "old-replaced.png", id: "2", created_at: old },
            { name: "new-upload.jpg", id: "3", created_at: fresh },
          ],
        },
      },
    },
  });
  assert.equal(await removeUnusedAvatars(avDb.db as never, now), 1);
  assert.deepEqual(avDb.removed, [{ bucket: "avatars", path: "u-1049/old-replaced.png" }]);
});

test("emptyStorageFolder empties >1,000 objects from offset 0 and guards against non-shrinking folders", async () => {
  const { emptyStorageFolder } = await import("../server/production/maintenance");
  const files = Array.from({ length: 1050 }, (_, i) => ({ name: `f-${String(i).padStart(4, "0")}.jpg`, id: String(i), created_at: "2026-01-01T00:00:00Z" }));
  const okDb = makeMaintenanceDb({
    maxStorageRows: 250,
    buckets: { "event-covers": { root: [], folders: { host1: files } } },
  });
  assert.equal(await emptyStorageFolder(okDb.db as never, "event-covers", "host1"), 1050);
  assert.equal(okDb.removed.length, 1050);
  assert.ok(okDb.listCalls.every((c) => c.offset === 0));

  // If remove pretends to succeed without deleting, guard breaks the loop with an error.
  const stuckDb = makeMaintenanceDb({
    buckets: { "event-covers": { root: [], folders: { host1: [{ name: "still-here.jpg", id: "1", created_at: "2026-01-01T00:00:00Z" }] } } },
  });
  stuckDb.db.storage.from = ((orig) => (bucket: string) => {
    const api = orig(bucket);
    return { ...api, remove: async () => ({ data: null, error: null }) };
  })(stuckDb.db.storage.from.bind(stuckDb.db.storage));
  await assert.rejects(() => emptyStorageFolder(stuckDb.db as never, "event-covers", "host1"), /did not shrink/);
});

test("the daily clean-up route needs the schedule's secret and supports dryRun", async () => {
  const route = await import("../app/api/v1/maintenance/route");
  const { maintenanceRoute } = await import("../server/production/maintenance");
  const saved = process.env.MEHFIL_CRON_SECRET;
  process.env.MEHFIL_CRON_SECRET = "cron-secret-value";
  const now = Date.parse("2026-12-26T00:00:00Z");
  const old = new Date(now - 5 * 86400_000).toISOString();
  try {
    assert.equal((await route.POST(req("/api/v1/maintenance/", { method: "POST", headers: { authorization: "Bearer wrong-secret-val" } }))).status, 401);
    assert.equal((await route.POST(req("/api/v1/maintenance/", { method: "POST" }))).status, 401);

    const fixture = makeMaintenanceDb({
      buckets: {
        "event-covers": { root: [{ name: "h1", id: null, created_at: null }], folders: { h1: [{ name: "old.jpg", id: "1", created_at: old }] } },
        avatars: { root: [{ name: "u1", id: null, created_at: null }], folders: { u1: [{ name: "old.png", id: "2", created_at: old }] } },
      },
    });
    const dryRes = await maintenanceRoute(
      req("/api/v1/maintenance/", { method: "POST", headers: { authorization: "Bearer cron-secret-value" }, body: JSON.stringify({ dryRun: true }) }),
      fixture.db as never,
      now,
    );
    assert.equal(dryRes.status, 200);
    assert.deepEqual((await dryRes.json()).data, {
      removedCovers: 0, removedAvatars: 0, dryRun: true, wouldRemoveCovers: 1, wouldRemoveAvatars: 1,
    });
    assert.equal(fixture.removed.length, 0);

    const realRes = await maintenanceRoute(
      req("/api/v1/maintenance/", { method: "POST", headers: { authorization: "Bearer cron-secret-value" }, body: "{}" }),
      fixture.db as never,
      now,
    );
    assert.equal(realRes.status, 200);
    assert.deepEqual((await realRes.json()).data, { removedCovers: 1, removedAvatars: 1 });
    assert.equal(fixture.removed.length, 2);

    const badJson = await maintenanceRoute(
      req("/api/v1/maintenance/", { method: "POST", headers: { authorization: "Bearer cron-secret-value" }, body: "{bad" }),
      fixture.db as never,
      now,
    );
    assert.equal(badJson.status, 400);
  } finally { if (saved === undefined) delete process.env.MEHFIL_CRON_SECRET; else process.env.MEHFIL_CRON_SECRET = saved; }
});

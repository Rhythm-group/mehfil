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

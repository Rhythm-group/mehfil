import test from "node:test";
import assert from "node:assert/strict";
import { groupPlans, leavingRefund, planStatus } from "../lib/plans";
import type { Event, Payment, Request } from "../types/domain";

const TODAY = "2099-01-10", NOW = "15:30";
const event = (id: string, date: string, more: Partial<Event> = {}) => ({ id, title: id, category: "Games", area: "Kothrud", date, time: "18:00", end: "20:00", capacity: 6, host: "h", description: "", rules: "", address: "", color: "", symbol: "", hostInfo: { name: "Mira K.", verified: true, hosted: 1, ratingCount: 0 }, ...more }) as Event;
const request = (eventId: string, status: Request["status"], more: Partial<Request> = {}) => ({ id: `r-${eventId}`, eventId, user: "me", note: "", status, token: "", checkedIn: false, ...more }) as Request;
const pay = (status: Payment["status"], more: Partial<Payment> = {}): Payment => ({ status, amount: 400, online: 400, method: "online", ...more });

const group = (pairs: Array<[Event, Request]>, nowTime = NOW) => {
  const g = groupPlans({ events: pairs.map(([e]) => e), requests: pairs.map(([, r]) => r) }, "me", TODAY, nowTime);
  return Object.fromEntries(Object.entries(g).map(([k, v]) => [k, v.map((p) => p.event.id)]).filter(([, v]) => v.length));
};

test("each gathering lands in exactly one group, in a useful order", () => {
  assert.deepEqual(group([
    [event("later", "2099-01-20"), request("later", "approved")],
    [event("sooner", "2099-01-12"), request("sooner", "approved")],
    [event("tonight", TODAY), request("tonight", "approved")],
    [event("owe-late", "2099-01-14"), request("owe-late", "approved", { payment: pay("due", { dueAt: "2099-01-12T10:00:00Z" }) })],
    [event("owe-soon", "2099-01-18"), request("owe-soon", "approved", { payment: pay("due", { dueAt: "2099-01-11T10:00:00Z" }) })],
    [event("asked", "2099-01-15"), request("asked", "pending")],
    [event("queue", "2099-01-13"), request("queue", "waitlisted")],
    [event("off", "2099-01-16", { status: "cancelled" }), request("off", "cancelled")],
    [event("no", "2099-01-17"), request("no", "declined")],
    [event("old", "2098-12-01"), request("old", "approved", { checkedIn: true })],
    [event("older", "2098-11-01"), request("older", "pending")],
  ]), { today: ["tonight"], toPay: ["owe-soon", "owe-late"], comingUp: ["sooner", "off", "later"], waiting: ["queue", "asked"], past: ["no", "old", "older"] });
});

test("the day itself: under way stays on top, an unanswered request closes at the start, and it's past at the end", () => {
  const e = event("tonight", TODAY);
  assert.deepEqual(group([[e, request("tonight", "approved")]], "19:00"), { today: ["tonight"] });
  assert.deepEqual(group([[e, request("tonight", "approved")]], "20:00"), { past: ["tonight"] });
  assert.deepEqual(group([[e, request("tonight", "pending")]], "17:59"), { waiting: ["tonight"] });
  assert.deepEqual(group([[e, request("tonight", "pending")]], "18:00"), { past: ["tonight"] });
  // Someone else's request for a gathering the user hosts isn't one of theirs.
  assert.deepEqual(group([[e, request("tonight", "approved", { user: "guest" })]]), {});
});

test("statuses say where someone stands", () => {
  const say = (r: Request, e = event("x", "2099-01-20")) => planStatus({ request: r, event: e }, TODAY, NOW).text;
  assert.equal(say(request("x", "approved")), "You're going");
  assert.equal(say(request("x", "approved", { seats: 2, partnerName: "Kabir" })), "You and Kabir are going");
  assert.equal(say(request("x", "approved", { seats: 2, friendToken: "t" })), "You're going");
  assert.equal(say(request("x", "approved", { seats: 0, companionOf: "r", partnerName: "Aanya" })), "You're going as Aanya's +1");
  assert.equal(say(request("x", "pending")), "Waiting for Mira to say yes");
  assert.equal(say(request("x", "waitlisted")), "You're on the waitlist");
  assert.equal(say(request("x", "pending"), event("x", "2099-01-01")), "Your place wasn't confirmed");
  assert.equal(say(request("x", "approved", { checkedIn: true }), event("x", "2099-01-01")), "You were there");
  assert.equal(say(request("x", "approved"), event("x", "2099-01-20", { status: "cancelled" })), "Cancelled by the host");
});

test("giving up a paid place: money comes back until 24 hours before the start", () => {
  const e = event("x", "2099-01-20"); // Starts 18:00 IST, 12:30 UTC.
  const at = (iso: string, payment?: Payment) => leavingRefund({ event: e, request: request("x", "approved", { payment }) }, Date.parse(iso));
  assert.deepEqual(at("2099-01-19T12:30:00Z", pay("received")), { kind: "online", amount: 400 });
  assert.deepEqual(at("2099-01-19T12:30:01Z", pay("received")), { kind: "none", amount: 400 });
  // A deposit returns what was paid online; cash is the host's to give back.
  assert.deepEqual(at("2099-01-10T00:00:00Z", pay("received", { amount: 600, online: 300, deposit: true })), { kind: "online", amount: 300 });
  assert.deepEqual(at("2099-01-10T00:00:00Z", pay("received", { method: "cash", online: undefined })), { kind: "cash", amount: 400 });
  assert.equal(at("2099-01-10T00:00:00Z", pay("due")), null);
  assert.equal(at("2099-01-10T00:00:00Z"), null);
});

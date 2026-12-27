import { test } from "node:test";
import assert from "node:assert/strict";
import { cancelMeans, doorState, entryCode, hostedGatherings, hostProblem, refundToSend, removeMeans } from "@/lib/hosting";
import type { Event, Request } from "@/types/domain";

const event = (more: Partial<Event> = {}) => ({ id: "e1", host: "me", title: "Supper", date: "2030-01-10", time: "18:00", end: "21:00", capacity: 6, status: "published", ...more }) as Event;
const request = (id: string, more: Partial<Request> = {}) => ({ id, eventId: "e1", user: `u-${id}`, guestName: `${id} Rao`, status: "approved", seats: 1, checkedIn: false, ...more }) as Request;
const cash = (status = "received") => ({ status, amount: 300, method: "cash" }) as Request["payment"];
const online = (status = "received", chargePaise?: number) => ({ status, amount: 300, online: 300, method: "online", chargePaise }) as Request["payment"];

test("hosted gatherings: places count the +1, and requests stop counting once it starts", () => {
  const state = { events: [event(), event({ id: "old", date: "2029-01-01" }), event({ id: "off", status: "cancelled" }), event({ id: "theirs", host: "them" })], requests: [
    request("Asha", { seats: 2 }), request("Friend", { seats: 0, companionOf: "Asha" }), request("Dev", { status: "pending", seats: 2 }), request("Pal", { status: "pending", companionOf: "Dev" }),
    request("Gone", { eventId: "off", status: "cancelled", payment: cash("refund_due") }),
  ] };
  const { current, past } = hostedGatherings(state, "me", "2030-01-10", "12:00");
  assert.deepEqual(current.map((h) => [h.event.id, h.taken, h.places, h.confirmed, h.asking]), [["e1", 2, 5, 2, 1]]);
  assert.deepEqual(past.map((h) => [h.event.id, h.refunds]), [["off", 1], ["old", 0]]);
  assert.equal(hostedGatherings(state, "me", "2030-01-10", "18:30").current[0].asking, 0);
});

test("only refunds the host has to send are theirs to do", () => {
  assert.equal(refundToSend(request("a", { payment: cash("refund_due") })), true);
  assert.equal(refundToSend(request("a", { payment: online("refund_failed") })), true);
  assert.equal(refundToSend(request("a", { payment: online("refund_due") })), false);
});

test("cancelling says who is told and what money goes back, and how", () => {
  assert.equal(cancelMeans([]), "Nobody has asked to join yet. This can't be undone.");
  const text = cancelMeans([request("a", { payment: online("received", 30708) }), request("b", { payment: cash() }), request("c", { status: "pending" }), request("d", { status: "declined", payment: cash() })]);
  assert.match(text, /the 2 people going and the 1 person waiting\./);
  assert.match(text, /₹307\.08 goes back .* payment fee included/);
  assert.match(text, /give back ₹300 that was paid to you in person/);
});

test("removing someone says what happens to their +1 and the waitlist", () => {
  const asha = request("Asha", { seats: 2, payment: online() });
  const friend = request("Ravi", { seats: 0, companionOf: "Asha" });
  assert.match(removeMeans(asha, [asha, friend], "open"), /Ravi is their \+1 and loses their place too/);
  assert.doesNotMatch(removeMeans(asha, [asha, friend], "open"), /waitlist/);
  const text = removeMeans(friend, [asha, friend, request("W", { status: "waitlisted" })], "approval");
  assert.match(text, /Asha keeps their own place\. Asha paid for both, and that isn't refunded automatically/);
  assert.match(text, /comes to you for an answer/);
});

test("the door opens two hours before and closes at the end", () => {
  const at = (today: string, now: string) => doorState(event(), today, now).state;
  assert.equal(doorState(event(), "2030-01-10", "12:00").opens, "16:00");
  assert.deepEqual([at("2030-01-09", "17:00"), at("2030-01-10", "15:59"), at("2030-01-10", "16:00"), at("2030-01-10", "21:00"), at("2030-01-10", "21:01"), at("2030-01-11", "17:00")], ["before", "before", "open", "open", "closed", "closed"]);
  assert.equal(doorState(event({ time: "01:00", end: "03:00" }), "2030-01-10", "00:00").state, "open");
});

test("entry codes work however they're typed, and scanned passes are left alone", () => {
  assert.equal(entryCode(" mf-ab12 cd34ef "), "MF-AB12CD34EF");
  assert.equal(entryCode("mfab12"), "MF-AB12");
  assert.equal(entryCode("eyJhbGciOi.Xyz-1"), "eyJhbGciOi.Xyz-1");
});

test("the server's own wording never reaches the host", () => {
  assert.match(hostProblem("Pass already used"), /already been used/);
  assert.match(hostProblem("duplicate key value violates constraint"), /didn't go through/);
});

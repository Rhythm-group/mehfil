import { test } from "node:test";
import assert from "node:assert/strict";
import { validateEvent } from "../lib/event-validation";
import type { Event } from "../types/domain";

const valid: Event = {
  id: "e1", title: "Board games and chai", category: "Games", area: "Kothrud", city: "Pune",
  date: "2099-01-03", time: "18:00", end: "21:00", capacity: 8, host: "host-1",
  description: "Meet new people over a few games.", rules: "Be kind.", address: "Community hall, Kothrud",
  color: "orange", symbol: "dice", joinMode: "approval",
};
const rejects = (patch: Partial<Event>, message: RegExp) =>
  assert.throws(() => validateEvent({ ...valid, ...patch } as Event), message);

test("a complete free event passes", () => {
  assert.doesNotThrow(() => validateEvent(valid));
});

test("every new category and the legacy names are accepted; unknown ones are not", () => {
  for (const category of ["Food", "Volunteering", "Other", "Board games", "Study & coding", "Chess"]) {
    assert.doesNotThrow(() => validateEvent({ ...valid, category }));
  }
  rejects({ category: "Nightlife" }, /supported category/);
});

test("required text, lengths and city are checked", () => {
  rejects({ title: "   " }, /Complete every event field/);
  rejects({ title: "x".repeat(91) }, /too long/);
  rejects({ address: "x".repeat(201) }, /too long/);
  rejects({ city: "" }, /city/);
});

test("a gathering is for two people or more, with no small upper limit", () => {
  rejects({ capacity: 1 }, /Capacity/);
  rejects({ capacity: 5_000_000 }, /Capacity/);
  for (const capacity of [2, 21, 50, 500]) assert.doesNotThrow(() => validateEvent({ ...valid, capacity } as never));
  rejects({ capacity: 4.5 }, /Capacity/);
});

test("dates must be real and the end must come after the start", () => {
  rejects({ date: "2099-02-30" }, /valid date/);
  rejects({ time: "21:00", end: "18:00" }, /End time/);
  rejects({ time: "25:00" }, /End time/);
});

test("joining mode and price are validated when present", () => {
  rejects({ joinMode: "invite" as Event["joinMode"] }, /joining mode/);
  rejects({ priceInr: -1 }, /price/);
  rejects({ priceInr: 2.5 }, /price/);
  assert.doesNotThrow(() => validateEvent({ ...valid, priceInr: 300 }));
});

test("cover photos must come from Mehfil's own storage bucket", () => {
  const prefix = "https://abc.supabase.co/storage/v1/object/public/event-covers/";
  assert.doesNotThrow(() => validateEvent({ ...valid, photo: `${prefix}user/1.jpg` }, { photoPrefix: prefix }));
  assert.throws(() => validateEvent({ ...valid, photo: "https://example.com/a.jpg" }, { photoPrefix: prefix }), /cover photo/);
  assert.throws(() => validateEvent({ ...valid, photo: `${prefix}x.jpg` }), /cover photo/); // no bucket configured
  assert.throws(() => validateEvent({ ...valid, photo: `${prefix}x.jpg"><script>` }, { photoPrefix: prefix }), /cover photo/);
});

test("meeting point and guest questions have limits", () => {
  assert.doesNotThrow(() => validateEvent({ ...valid, meetingPoint: "Metro gate 2", questions: ["Played Catan before?"] }));
  rejects({ meetingPoint: "x".repeat(121) }, /meeting point/);
  rejects({ questions: ["a", "b", "c", "d"].map((q) => q.repeat(5)) }, /questions/);
  rejects({ questions: ["no"] }, /questions/);
});

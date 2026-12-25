import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyListing, listingFromDraft, listingFromEvent, toEventPayload, validateSection, type ListingForm } from "../components/live/listing";
import { validateEvent } from "../lib/event-validation";
import type { Event } from "../types/domain";

const filled: ListingForm = {
  ...emptyListing, title: "Sketch walk", category: "Creative", description: "Bring a sketchbook.",
  date: "2099-02-01", time: "09:00", end: "11:00", city: "Chennai", area: "Besant Nagar", address: "Elliot's Beach",
  questions: ["What do you like to draw?"], capacity: "8", pricing: "venue", price: "250", includes: "Coffee", rules: "Be kind.",
};

test("each section reports only its own missing fields", () => {
  assert.deepEqual(Object.keys(validateSection(emptyListing, "basics", "2099-01-01")).sort(), ["description", "title"]);
  assert.deepEqual(Object.keys(validateSection(emptyListing, "schedule", "2099-01-01")).sort(), ["address", "area", "city", "date", "end", "time"]);
  for (const key of ["basics", "schedule", "eligibility", "guests"] as const) {
    assert.deepEqual(validateSection(filled, key, "2099-01-01"), {}, key);
  }
});

test("schedule and pricing rules match what the server accepts", () => {
  assert.ok(validateSection({ ...filled, date: "2098-12-31" }, "schedule", "2099-01-01").date);
  assert.ok(validateSection({ ...filled, end: "08:00" }, "schedule", "2099-01-01").end);
  assert.ok(validateSection({ ...filled, price: "0" }, "guests", "2099-01-01").price);
  assert.ok(validateSection({ ...filled, capacity: "21" }, "guests", "2099-01-01").capacity);
  assert.ok(validateSection({ ...filled, questions: ["ok?", "  "] }, "eligibility", "2099-01-01").question1);
});

test("a completed form produces an event the server validator accepts", () => {
  const payload = toEventPayload(filled, "host-1");
  assert.equal(payload.priceInr, 250);
  assert.equal(payload.includes, "Coffee");
  assert.doesNotThrow(() => validateEvent({ ...payload, photo: undefined } as unknown as Event));
  assert.equal(toEventPayload({ ...filled, pricing: "free" }, "host-1").priceInr, 0);
});

test("drafts restore safely and 'host again' copies a past event without its date", () => {
  assert.equal(listingFromDraft({ title: "Half done" }).capacity, "8");
  assert.equal(listingFromDraft({ questions: ["a", "b", "c", "d"] as string[] }).questions.length, 3);
  const copy = listingFromEvent({ ...toEventPayload(filled, "host-1"), id: "e1", address: "Exact address is shared with approved guests on the gathering day" } as unknown as Event);
  assert.equal(copy.title, "Sketch walk");
  assert.equal(copy.date, "");
  assert.equal(copy.address, "");
  assert.equal(copy.pricing, "venue");
});

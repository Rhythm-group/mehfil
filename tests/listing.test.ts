import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyListing, lengthText, listingFromDraft, listingFromEvent, publishProblem, toEventPayload, validateSection, type ListingForm } from "../components/live/listing";
import { validateEvent } from "../lib/event-validation";
import type { Event } from "../types/domain";
import { readFileSync } from "node:fs";

const filled: ListingForm = {
  ...emptyListing, title: "Sketch walk", category: "Creative", description: "Bring a sketchbook.",
  date: "2099-02-01", time: "09:00", end: "11:00", city: "Chennai", area: "Besant Nagar", address: "Elliot's Beach",
  questions: ["What do you like to draw?"], capacity: "8", pricing: "venue", price: "250", includes: "Coffee", rules: "Be kind.",
};

test("each section reports only its own missing fields", () => {
  assert.deepEqual(Object.keys(validateSection(emptyListing, "basics", "2099-01-01")).sort(), ["category", "description", "title"]);
  assert.deepEqual(Object.keys(validateSection(emptyListing, "schedule", "2099-01-01")).sort(), ["address", "area", "city", "date", "end", "time"]);
  for (const key of ["basics", "schedule", "eligibility", "guests"] as const) {
    assert.deepEqual(validateSection(filled, key, "2099-01-01"), {}, key);
  }
});

test("schedule and pricing rules match what the server accepts", () => {
  assert.ok(validateSection({ ...filled, date: "2098-12-31" }, "schedule", "2099-01-01").date);
  assert.ok(validateSection({ ...filled, end: "08:00" }, "schedule", "2099-01-01").end);
  assert.ok(validateSection({ ...filled, price: "0" }, "guests", "2099-01-01").price);
  assert.ok(validateSection({ ...filled, capacity: "1" }, "guests", "2099-01-01").capacity);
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

test("feed search text is reduced to characters that are safe inside a PostgREST filter", async () => {
  const { searchTerm } = await import("../server/production/feed");
  assert.equal(searchTerm('board),title.eq."x"(games'), "board title eq x games");
  assert.equal(searchTerm("  Café   chess*%_ "), "Café chess");
  assert.equal(searchTerm("Aanya's poetry-night"), "Aanya's poetry-night");
  assert.equal(searchTerm("x".repeat(100)).length, 60);
});

test("browse categories include the legacy categories they replaced", async () => {
  const { categoryMembers } = await import("../lib/live-categories");
  assert.deepEqual(categoryMembers("Games"), ["Games", "Board games", "Chess"]);
  assert.deepEqual(categoryMembers("Tech"), ["Tech", "Study & coding"]);
  assert.deepEqual(categoryMembers("Music"), ["Music"]);
  assert.equal(categoryMembers("Nope"), null);
});

test("cards use the thumbnail saved next to an uploaded cover", async () => {
  const { thumbnailUrl } = await import("../components/live/LiveArt");
  const cover = "https://x.supabase.co/storage/v1/object/public/event-covers/u1/abc.jpg";
  assert.equal(thumbnailUrl(cover), "https://x.supabase.co/storage/v1/object/public/event-covers/u1/abc-thumb.jpg");
  assert.equal(thumbnailUrl("https://elsewhere.example/photo.png"), "https://elsewhere.example/photo.png");
});

test("the venue pin is kept only when its coordinates are real, and is sent with the listing", async () => {
  const { validPin } = await import("../components/live/listing");
  assert.deepEqual(validPin({ latitude: 18.50739912, longitude: 73.8076481 }), { latitude: 18.507399, longitude: 73.807648 });
  assert.equal(validPin({ latitude: 91, longitude: 0 }), null);
  assert.equal(validPin({ latitude: "x", longitude: 1 }), null);
  assert.equal(validPin(null), null);
  assert.equal(listingFromDraft({ title: "T", pin: { latitude: NaN, longitude: 2 } as never }).pin, null);
  const form = { ...emptyListing, pin: { latitude: 18.5, longitude: 73.8 } };
  assert.deepEqual(toEventPayload(form, "u1").venuePoint, { latitude: 18.5, longitude: 73.8 });
  assert.equal(toEventPayload(emptyListing, "u1").venuePoint, undefined);
});

test("a start time already past today is caught before the server refuses it", () => {
  const today = { ...filled, date: "2099-01-01" };
  assert.ok(validateSection({ ...today, time: "09:00" }, "schedule", "2099-01-01", "09:00").time);
  assert.equal(validateSection({ ...today, time: "09:01" }, "schedule", "2099-01-01", "09:00").time, undefined);
  assert.equal(validateSection({ ...filled, time: "09:00" }, "schedule", "2099-01-01", "23:00").time, undefined);
});

test("how long a gathering lasts reads as people say it", () => {
  assert.equal(lengthText("18:00", "20:00"), "2 hours");
  assert.equal(lengthText("18:00", "19:30"), "1 hour 30 min");
  assert.equal(lengthText("18:00", "18:45"), "45 min");
  assert.equal(lengthText("18:00", "17:00"), "");
  assert.equal(lengthText("", "17:00"), "");
});

test("every reason the database gives for refusing an edit has our own words", () => {
  const sql = readFileSync("supabase/migrations/20270110_razorpay_gateway.sql", "utf8");
  const edit = sql.slice(sql.indexOf("FUNCTION public.mehfil_edit_event"));
  const reasons = [...edit.slice(0, edit.indexOf("$$;")).matchAll(/RAISE EXCEPTION '((?:[^']|'')+)'/g)].map((m) => m[1].replaceAll("''", "'"));
  assert.ok(reasons.length >= 8, `found ${reasons.length}`);
  for (const reason of [...reasons, "Choose a supported city", "Choose a valid cover photo.", "Add your name, email and date of birth before hosting", "You've published a lot of gatherings today. Try again tomorrow.", "Connect Razorpay in Host studio to take payments online, or choose pay at the venue"]) {
    const { text } = publishProblem(reason);
    assert.ok(text && text !== reason, reason);
  }
  assert.equal(publishProblem("Database unavailable").text, "");
});

test("an old category is shown as the one that replaced it", () => {
  assert.equal(listingFromEvent({ ...toEventPayload(filled, "h"), id: "e", category: "Board games" } as unknown as Event).category, "Games");
});

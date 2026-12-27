import test from "node:test";
import assert from "node:assert/strict";
import type { Event, Request, Review } from "../types/domain";
import { hostingFacts } from "../lib/people";
import { feedbackClosed, peopleToRate, ratingTags } from "../lib/reviews";

const event = { id: "e", host: "h", date: "2026-12-20", status: "published", hostInfo: { name: "Mira K.", verified: true, hosted: 1, ratingCount: 0 } } as unknown as Event;
const ask = (user: string, more: Partial<Request> = {}) => ({ id: `r-${user}`, eventId: "e", user, status: "approved", checkedIn: true, guestName: user.toUpperCase(), ...more }) as Request;
const TODAY = "2026-12-21";

test("feedback opens the day after, for the host and guests who were checked in", () => {
  assert.equal(feedbackClosed(event, "g", [ask("g")], TODAY), null);
  assert.equal(feedbackClosed(event, "h", [ask("g")], TODAY), null);
  assert.equal(feedbackClosed(event, "g", [ask("g")], "2026-12-20"), "too-early");
  assert.equal(feedbackClosed(event, "g", [ask("g", { checkedIn: false })], TODAY), "not-checked-in");
  assert.equal(feedbackClosed(event, "x", [ask("g")], TODAY), "not-in");
  assert.equal(feedbackClosed(event, "g", [ask("g", { status: "cancelled" })], TODAY), "not-in");
  assert.equal(feedbackClosed(event, "h", [ask("g", { checkedIn: false })], TODAY), "nobody-came");
  assert.equal(feedbackClosed({ ...event, status: "cancelled" } as Event, "g", [ask("g")], TODAY), "cancelled");
  assert.equal(feedbackClosed(event, "h", [ask("g", { eventId: "another" })], TODAY), "nobody-came");
});

test("hosts rate only guests who came, guests rate only the host, and each rating finds its person", () => {
  const reviews: Review[] = [{ eventId: "e", from: "h", to: "a", rating: 5, tags: [] }, { eventId: "e", from: "a", to: "h", rating: 4, tags: [] }];
  const hosting = peopleToRate(event, "h", [ask("a"), ask("b"), ask("c", { checkedIn: false }), ask("d", { eventId: "other" })], reviews);
  assert.deepEqual(hosting.map((p) => [p.name, p.mine?.rating, p.theirs?.rating]), [["A", 5, 4], ["B", undefined, undefined]]);
  assert.deepEqual(peopleToRate(event, "a", [ask("a")], reviews).map((p) => [p.name, p.mine?.rating, p.theirs?.rating]), [["Mira K.", 4, 5]]);
});

test("the words offered with a rating always fit what the server accepts", () => {
  for (const about of ["host", "guest"] as const) for (const rating of [1, 2, 3, 4, 5]) {
    const tags = ratingTags(about, rating);
    assert.ok(tags.length > 0 && tags.length <= 4 && tags.every((t) => t.length <= 50));
  }
});

test("a track record says only what is known", () => {
  const person = { host: true, hosted: 0, ratingCount: 2, followers: 1, attended: 0, upcoming: [] };
  assert.deepEqual(hostingFacts(person), { headline: "New host.", details: ["1 follower"] });
  assert.deepEqual(hostingFacts({ ...person, hosted: 1, rating: 5, ratingCount: 3, followers: 1200, attended: 2 }),
    { headline: "Hosted 1 gathering. Rated 5.0 out of 5.", details: ["3 ratings", "1,200 followers", "Been to 2 gatherings"] });
  assert.equal(hostingFacts({ ...person, host: false }).headline, "No gatherings yet.");
});

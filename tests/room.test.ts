import test from "node:test";
import assert from "node:assert/strict";
import { linkParts, roomClosedReason } from "../lib/room";

const links = (text: string) => linkParts(text).filter((p) => p.href).map((p) => p.href);

test("web links in messages become links, without swallowing the punctuation around them", () => {
  assert.deepEqual(linkParts("Meet here: https://maps.app.goo.gl/abc. See you!"), [
    { text: "Meet here: " }, { text: "https://maps.app.goo.gl/abc", href: "https://maps.app.goo.gl/abc" }, { text: ". See you!" }]);
  assert.deepEqual(links("(see https://example.com/a) and https://en.wikipedia.org/wiki/Chai_(drink)"), ["https://example.com/a", "https://en.wikipedia.org/wiki/Chai_(drink)"]);
  assert.deepEqual(links("https://a.in\nhttp://b.in?q=1&r=2"), ["https://a.in", "http://b.in?q=1&r=2"]);
});

test("nothing else becomes a link, and no text is lost", () => {
  for (const text of ["javascript:alert(1)", "data:text/html,hi", "https://", "just words", "mail me@x.in", "a <b>https://</b>"]) {
    assert.deepEqual(links(text), [], text);
    assert.equal(linkParts(text).map((p) => p.text).join(""), text);
  }
  const mixed = "One https://a.in, two (https://b.in/x). Three";
  assert.equal(linkParts(mixed).map((p) => p.text).join(""), mixed);
});

test("a closed room says why, and a passing problem doesn't close it", () => {
  assert.match(roomClosedReason("Forbidden")!, /no longer have a place/);
  assert.match(roomClosedReason("This gathering is closed")!, /cancelled/);
  assert.match(roomClosedReason("This room's messages have been deleted")!, /deleted/);
  assert.equal(roomClosedReason("Failed to fetch"), null);
  assert.equal(roomClosedReason("Request failed (503)"), null);
});

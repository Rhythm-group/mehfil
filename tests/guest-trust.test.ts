import { test } from "node:test";
import assert from "node:assert/strict";
import { gatheringTimes, googleCalendarLink, icsFile } from "../lib/calendar";
import { publicName } from "../server/production/feed";
import { spotsText, trackRecord } from "../components/live/HostInfo";

const gathering = { id: "ev-1", title: "Chess, chai; and chat", date: "2026-12-31", time: "18:30", end: "21:00", area: "Kothrud", city: "Pune", address: "Exact address is shared with approved guests on the gathering day" };

test("gathering times are converted from IST to UTC, including past midnight", () => {
  const { start, end } = gatheringTimes(gathering);
  assert.equal(start.toISOString(), "2026-12-31T13:00:00.000Z");
  assert.equal(end.toISOString(), "2026-12-31T15:30:00.000Z");
  const late = gatheringTimes({ date: "2026-12-31", time: "22:00", end: "01:00" });
  assert.equal(late.end.toISOString(), "2026-12-31T19:30:00.000Z");
});

test("calendar links and files carry the right times and keep the venue private until revealed", () => {
  const link = new URL(googleCalendarLink(gathering, "https://mehfil.example/r/ev-1"));
  assert.equal(link.searchParams.get("dates"), "20261231T130000Z/20261231T153000Z");
  assert.equal(link.searchParams.get("location"), "Kothrud, Pune");
  const ics = icsFile(gathering, "https://mehfil.example/r/ev-1", new Date("2026-12-25T00:00:00Z"));
  assert.match(ics, /DTSTART:20261231T130000Z\r\n/);
  assert.match(ics, /SUMMARY:Chess\\, chai\\; and chat\r\n/);
  assert.match(ics, /LOCATION:Kothrud\\, Pune\r\n/);
  assert.ok(ics.split("\r\n").every((line) => new TextEncoder().encode(line).length <= 75), "lines are folded");
  const revealed = icsFile({ ...gathering, address: "12 MG Road" }, "https://x/r/ev-1");
  assert.match(revealed, /LOCATION:12 MG Road/);
});

test("hosts are shown by first name and last initial", () => {
  assert.equal(publicName("Aman Vaibhav"), "Aman V.");
  assert.equal(publicName("  Mira  "), "Mira");
  assert.equal(publicName("Ana de la cruz"), "Ana C.");
  assert.equal(publicName("New member"), "Mehfil host");
  assert.equal(publicName(null), "Mehfil host");
});

test("places left and the host's track record read naturally", () => {
  assert.equal(spotsText({ spotsLeft: 3 }), "3 places left");
  assert.equal(spotsText({ spotsLeft: 1 }), "1 place left");
  assert.equal(spotsText({ spotsLeft: 0 }), "Full · join the waitlist");
  assert.equal(spotsText({}), "");
  assert.equal(trackRecord({ name: "A", verified: true, hosted: 0, ratingCount: 0 }), "New host");
  assert.equal(trackRecord({ name: "A", verified: true, hosted: 4, rating: 4.8, ratingCount: 12 }), "Hosted 4 gatherings · ★ 4.8 (12)");
  assert.equal(trackRecord({ name: "A", verified: false, hosted: 1, ratingCount: 2 }), "Hosted 1 gathering");
});

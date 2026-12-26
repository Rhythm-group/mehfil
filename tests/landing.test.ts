import assert from "node:assert/strict";
import test from "node:test";
import { landingExamples } from "../lib/landing-examples";
import { dayBlock } from "../lib/formatters";

test("landing examples always fall within the next seven days, on their own weekday", () => {
  for (const today of ["2026-12-27", "2026-12-31", "2027-02-28", "2028-02-28"]) {
    for (const example of landingExamples(today)) {
      const days = (Date.parse(example.date) - Date.parse(today)) / 86400000;
      assert.ok(days >= 1 && days <= 7, `${example.id} is ${days} days after ${today}`);
    }
    assert.equal(dayBlock(landingExamples(today).find((e) => e.id === "carrom")!.date).weekday, "Sun");
  }
});

test("the date block shows the weekday and day in India", () => {
  assert.deepEqual(dayBlock("2027-01-03"), { weekday: "Sun", day: "3" });
});

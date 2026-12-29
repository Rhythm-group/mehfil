import test from "node:test";
import assert from "node:assert/strict";
import { dropUnfinished, keepUnfinished, PAYMENT_RESULTS, readUnfinished } from "../lib/hosting-setup";
import { readFileSync } from "node:fs";

test("every way back from Razorpay has its own words", () => {
  const results = [...new RegExp(`back = \\(result: ([^)]+)\\)`).exec(readFileSync("server/production/gateway.ts", "utf8"))![1].matchAll(/"(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(results.sort(), Object.keys(PAYMENT_RESULTS).sort());
});

test("an unfinished gathering comes back only to the same person, within the hour", () => {
  const kept = new Map<string, string>();
  const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
  keepUnfinished(store, { userId: "me", route: "d1", draftId: "d1", step: 3, form: { title: "Supper" } }, 1000);
  assert.equal(readUnfinished<{ title: string }>(store, "me", 2000)?.form.title, "Supper");
  assert.equal(readUnfinished(store, "someone-else", 2000), null);
  assert.equal(readUnfinished(store, "me", 1000 + 60 * 60 * 1000), null);
  kept.set("mehfil-unfinished-gathering", "{broken");
  assert.equal(readUnfinished(store, "me", 2000), null);
  dropUnfinished(store);
  assert.equal(kept.size, 0);
});

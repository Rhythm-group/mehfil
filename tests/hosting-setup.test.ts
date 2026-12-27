import test from "node:test";
import assert from "node:assert/strict";
import { aadhaarLabel, dropUnfinished, keepUnfinished, PAYMENT_RESULTS, readUnfinished, VERIFICATION_PROBLEMS } from "../lib/hosting-setup";
import { readFileSync } from "node:fs";

test("every way back from DigiLocker and Razorpay has its own words", () => {
  const results = (file: string, name: string) => [...new RegExp(`back = \\(result: ([^)]+)\\)`).exec(readFileSync(file, "utf8"))![1].matchAll(/"(\w+)"/g)].map((m) => m[1]).filter((r) => r !== name);
  assert.deepEqual(results("server/production/hosting.ts", "verified").sort(), Object.keys(VERIFICATION_PROBLEMS).sort());
  assert.deepEqual(results("server/production/gateway.ts", "").sort(), Object.keys(PAYMENT_RESULTS).sort());
});

test("the Aadhaar label shows digits only when there are some", () => {
  assert.equal(aadhaarLabel("XXXX XXXX 1234"), "Aadhaar XXXX XXXX 1234");
  assert.equal(aadhaarLabel("Aadhaar via DigiLocker"), "Aadhaar");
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

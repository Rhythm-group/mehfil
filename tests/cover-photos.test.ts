import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { coverPhoto } from "@/lib/cover-photos";
import { LEGACY_CATEGORIES, LIVE_CATEGORIES } from "@/lib/live-categories";

test("every category has a photo, in both sizes", () => {
  for (const category of [...LIVE_CATEGORIES, ...LEGACY_CATEGORIES, "", "Something new"]) {
    for (const file of Object.values(coverPhoto({ category }))) assert.ok(existsSync(`public${file}`), file);
  }
});

test("every closer photo a title can pick exists", () => {
  const slugs = [...readFileSync("lib/cover-photos.ts", "utf8").matchAll(/\/i, "([\w/-]+)"\]/g)].map((m) => m[1]);
  assert.ok(slugs.length > 10);
  for (const slug of slugs) for (const size of ["", "-small"]) assert.ok(existsSync(`public/images/${slug}${size}.webp`), slug);
});

test("a title picks a closer photo by whole words, within its category", () => {
  const of = (category: string, title: string) => coverPhoto({ category, title }).src;
  assert.equal(of("Games", "Rapid chess in the park"), "/images/chess.webp");
  assert.equal(of("Chess", "Sunday game"), "/images/chess.webp");
  assert.equal(of("Sports", "Badminton doubles"), "/images/demo/badminton.webp");
  assert.equal(of("Outdoors", "Brunch and a walk"), "/images/outdoors.webp"); // "Brunch" isn't a run.
  assert.equal(of("Books", "Running book club"), "/images/books.webp");
});

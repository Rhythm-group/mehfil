import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSocial, socialUrl, socialsOf } from "@/lib/socials";

test("socials: usernames and pasted links become usernames", () => {
  assert.equal(parseSocial("instagram", "@aman.v"), "aman.v");
  assert.equal(parseSocial("instagram", "https://www.instagram.com/aman.v/?igsh=abc"), "aman.v");
  assert.equal(parseSocial("instagram", "instagram.com/aman_v"), "aman_v");
  assert.equal(parseSocial("snapchat", "https://www.snapchat.com/add/aman-v1"), "aman-v1");
  assert.equal(parseSocial("snapchat", "snapchat.com/amanv"), "amanv");
  assert.equal(parseSocial("linkedin", "https://in.linkedin.com/in/aman-vaibhav-123/"), "aman-vaibhav-123");
  assert.equal(parseSocial("x", "https://twitter.com/aman_v"), "aman_v");
  assert.equal(parseSocial("x", "x.com/aman_v?s=20"), "aman_v");
  assert.equal(parseSocial("x", "  "), "");
});

test("socials: anything that isn't that network's username is refused", () => {
  // Links to other sites can't pass as a social profile.
  assert.equal(parseSocial("instagram", "https://evil.example/instagram.com/aman"), null);
  assert.equal(parseSocial("linkedin", "https://www.linkedin.com/company/mehfil"), null);
  assert.equal(parseSocial("x", "javascript:alert(1)"), null);
  // Each network's own username rules.
  assert.equal(parseSocial("instagram", "aman..v"), null);
  assert.equal(parseSocial("instagram", ".aman"), null);
  assert.equal(parseSocial("instagram", "a".repeat(31)), null);
  assert.equal(parseSocial("snapchat", "1aman"), null);
  assert.equal(parseSocial("snapchat", "am"), null);
  assert.equal(parseSocial("x", "this_is_way_too_long"), null);
  assert.equal(parseSocial("linkedin", "ab"), null);
  assert.equal(parseSocial("instagram", "aman v"), null);
});

test("socials: links are built by Mehfil, and only set ones are shown", () => {
  assert.equal(socialUrl("instagram", "aman.v"), "https://www.instagram.com/aman.v/");
  assert.equal(socialUrl("snapchat", "amanv"), "https://www.snapchat.com/add/amanv");
  assert.equal(socialUrl("linkedin", "aman-v"), "https://www.linkedin.com/in/aman-v/");
  assert.equal(socialUrl("x", "aman_v"), "https://x.com/aman_v");
  assert.deepEqual(socialsOf({ social_instagram: "aman.v", social_snapchat: null, social_linkedin: "", social_x: "aman_v" }), { instagram: "aman.v", x: "aman_v" });
});

import assert from "node:assert/strict";
import test from "node:test";
import { dateOfBirth, nationalDigits, signInProblem } from "../lib/sign-in";

test("a pasted number keeps its ten national digits", () => {
  for (const typed of ["+91 98765 43210", "09876543210", "98765-43210", "919876543210"]) assert.equal(nationalDigits(typed), "9876543210");
  assert.equal(nationalDigits("9198765432"), "9198765432"); // A ten-digit number may itself start with 91.
});

test("a typed date of birth must be a real day in the past", () => {
  const today = "2026-12-27";
  assert.deepEqual(dateOfBirth("5", "3", "1999", today), { dob: "1999-03-05" });
  assert.deepEqual(dateOfBirth("29", "2", "2000", today), { dob: "2000-02-29" });
  for (const [day, month, year] of [["", "3", "1999"], ["5", "", "1999"], ["31", "2", "1999"], ["29", "2", "1999"], ["0", "1", "1999"], ["x", "1", "1999"], ["5", "3", "99"], ["28", "12", "2026"], ["1", "1", "1899"]]) {
    assert.ok("error" in dateOfBirth(day, month, year, today), `${day}/${month}/${year}`);
  }
});

test("sign-in errors never show the service's own wording", () => {
  assert.equal(signInProblem({ message: "For security purposes, you can only request this after 42 seconds.", status: 429 }, "send").wait, 42);
  assert.match(signInProblem({ code: "over_request_rate_limit", status: 429, message: "x" }, "verify").text, /Wait a few minutes/);
  assert.match(signInProblem({ code: "otp_expired", status: 403, message: "Token has expired or is invalid" }, "verify").text, /isn't right/);
  assert.match(signInProblem({ name: "AuthRetryableFetchError", message: "Failed to fetch", status: 0 }, "send").text, /couldn't connect/);
  assert.match(signInProblem(new Error("Live sign-in is not configured"), "send").text, /can't send codes/);
  for (const step of ["send", "verify"] as const) assert.doesNotMatch(signInProblem(new Error("kaboom"), step).text, /kaboom/);
});

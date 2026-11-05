import { test } from "node:test";
import assert from "node:assert/strict";

import { AuthService } from "@/server/services/auth.service";
import { KycService } from "@/server/services/kyc.service";
import { EventService } from "@/server/services/event.service";
import { QuotaService } from "@/server/services/quota.service";
import { store } from "@/server/db/store";

test("API: AuthService handles OTP and registration", () => {
  const otpRes = AuthService.sendOtp("9876543210");
  assert.equal(otpRes.success, true);

  // Valid verification with new user
  const loginRes = AuthService.verifyOtpAndLogin(
    "9876543210",
    "123456",
    "Rohan Gupta",
    "rohan@gmail.com",
    "guest",
  );
  assert.equal(loginRes.success, true);
  assert.equal(loginRes.profile?.name, "Rohan Gupta");
  assert.equal(loginRes.profile?.hostVerified, false);
});

test("API: KycService handles Aadhaar and PAN verification", () => {
  const user = store.getProfileByPhone("9876543210");
  assert.ok(user);

  // Request Aadhaar OTP
  const reqRes = KycService.requestAadhaarOtp("123456789012");
  assert.equal(reqRes.success, true);

  // Verify Aadhaar
  const verifRes = KycService.verifyAadhaar(user.id, "123456789012", "123456");
  assert.equal(verifRes.success, true);
  assert.equal(verifRes.profile?.hostVerified, true);
  assert.equal(verifRes.profile?.kycStatus, "verified");
  assert.equal(verifRes.maskedId, "XXXX-XXXX-9012");

  // Verify PAN on a new profile
  const panUser = {
    id: crypto.randomUUID(),
    phone: "9123456789",
    name: "Vikram Mehta",
    email: "vikram@gmail.com",
    verified: true,
    hostVerified: false,
  };
  store.saveProfile(panUser);

  const panRes = KycService.verifyPan(panUser.id, "ABCDE1234F", "Vikram Mehta");
  assert.equal(panRes.success, true);
  assert.equal(panRes.profile?.hostVerified, true);
  assert.equal(panRes.profile?.kycDocumentType, "pan");
});

test("API: EventService creates events only for verified hosts & masks addresses", () => {
  const events = EventService.listEvents();
  assert.ok(events.length > 0);
  assert.equal(events[0].address, "Exact address revealed to approved guests");

  // Unverified user fails to create event
  const unverifiedUser = {
    id: crypto.randomUUID(),
    phone: "9999988888",
    name: "Unverified Host",
    email: "fake@gmail.com",
    verified: true,
    hostVerified: false,
  };
  store.saveProfile(unverifiedUser);

  const failCreate = EventService.createEvent({
    id: "unauthorized-event",
    title: "Sneaky Event",
    category: "Music",
    area: "Indiranagar",
    city: "Bengaluru",
    date: "2026-11-20",
    time: "18:00",
    end: "21:00",
    capacity: 10,
    host: unverifiedUser.id,
    description: "Test",
    rules: "None",
    address: "Secret Flat 101",
    color: "blue",
    symbol: "record",
  });
  assert.equal(failCreate.success, false);
  assert.match(failCreate.error!, /Host trust verification required/);
});

test("API: QuotaService enforces gender ratio and auto-promotes waitlist", () => {
  // Create an event with balanced parity (capacity 2: 1 Male / 1 Female)
  const host = store.getProfiles().find((p) => p.hostVerified);
  assert.ok(host);

  const testEvent = {
    id: "ratio-test-event",
    title: "Ratio Test Meetup",
    category: "Board games",
    area: "Koramangala",
    city: "Bengaluru",
    date: "2026-11-25",
    time: "17:00",
    end: "20:00",
    capacity: 2,
    host: host.id,
    description: "Ratio test",
    rules: "Alcohol-free",
    address: "Koramangala 4th Block",
    color: "green",
    symbol: "dice",
    joinMode: "open" as const,
    ratioMode: "balanced_parity" as const,
  };
  store.addEvent(testEvent);

  // 1. Male takes spot 1 (Male quota is 1)
  const r1 = QuotaService.reserveSlot(testEvent, "male-user-1", "male");
  assert.equal(r1.status, "confirmed");

  // 2. Second Male attempts to book -> Male quota full -> Waitlisted!
  const r2 = QuotaService.reserveSlot(testEvent, "male-user-2", "male");
  assert.equal(r2.status, "waitlisted");
  assert.equal(r2.waitlistPosition, 1);

  // 3. Female user books -> Female spot available -> Confirmed!
  const r3 = QuotaService.reserveSlot(testEvent, "female-user-1", "female");
  assert.equal(r3.status, "confirmed");

  // 4. Male-user-1 cancels -> Male-user-2 is automatically promoted!
  const cancelRes = QuotaService.cancelSlot(testEvent.id, "male-user-1");
  assert.equal(cancelRes.cancelled, true);
  assert.equal(cancelRes.promotedUser, "male-user-2");

  // Check updated request
  const promotedReq = store.getUserEventRequest(testEvent.id, "male-user-2");
  assert.equal(promotedReq?.status, "approved");
  assert.ok(promotedReq?.ticketCode?.startsWith("MF-"));
});


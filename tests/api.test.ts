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

import { NextRequest } from "next/server";
import { GET as healthGet } from "@/app/api/v1/health/route";
import { POST as otpSendPost } from "@/app/api/v1/auth/otp/send/route";
import { POST as otpVerifyPost } from "@/app/api/v1/auth/otp/verify/route";
import { GET as usersMeGet, PATCH as usersMePatch } from "@/app/api/v1/users/me/route";
import { POST as kycAadhaarPost } from "@/app/api/v1/host/kyc/verify-aadhaar/route";
import { POST as kycPanPost } from "@/app/api/v1/host/kyc/verify-pan/route";
import { GET as eventsGet, POST as eventsPost } from "@/app/api/v1/events/route";
import { GET as eventDetailGet } from "@/app/api/v1/events/[id]/route";
import { GET as eventQuotaGet } from "@/app/api/v1/events/[id]/quota/route";
import { POST as eventRsvpPost } from "@/app/api/v1/events/[id]/rsvp/route";
import { POST as eventCancelPost } from "@/app/api/v1/events/[id]/cancel/route";
import { GET as rosterGet } from "@/app/api/v1/organizer/events/[id]/roster/route";
import { POST as checkInPost } from "@/app/api/v1/organizer/check-in/route";

test("HTTP Routes: All REST API v1 endpoints respond with valid schemas", async () => {
  // 1. Health
  const healthRes = await healthGet();
  assert.equal(healthRes.status, 200);
  const healthJson = await healthRes.json();
  assert.equal(healthJson.data.status, "online");

  // 2. Auth OTP send
  const sendReq = new NextRequest("http://localhost:3000/api/v1/auth/otp/send", {
    method: "POST",
    body: JSON.stringify({ phone: "9876500001" }),
  });
  const sendRes = await otpSendPost(sendReq);
  assert.equal(sendRes.status, 200);

  // 3. Auth OTP verify & register
  const verifyReq = new NextRequest("http://localhost:3000/api/v1/auth/otp/verify", {
    method: "POST",
    body: JSON.stringify({
      phone: "9876500001",
      otp: "123456",
      name: "Tanya Sen",
      email: "tanya@gmail.com",
      role: "guest",
    }),
  });
  const verifyRes = await otpVerifyPost(verifyReq);
  assert.equal(verifyRes.status, 200);
  const verifyJson = await verifyRes.json();
  const userId = verifyJson.data.profile.id;
  assert.ok(userId);

  // 4. Users /me GET
  const meReq = new NextRequest(`http://localhost:3000/api/v1/users/me?userId=${userId}`);
  const meRes = await usersMeGet(meReq);
  assert.equal(meRes.status, 200);
  const meJson = await meRes.json();
  assert.equal(meJson.data.name, "Tanya Sen");

  // 5. Users /me PATCH
  const patchReq = new NextRequest(`http://localhost:3000/api/v1/users/me?userId=${userId}`, {
    method: "PATCH",
    body: JSON.stringify({ name: "Tanya Sharma" }),
  });
  const patchRes = await usersMePatch(patchReq);
  assert.equal(patchRes.status, 200);

  // 6. Host KYC Aadhaar request & verify
  const aadhaarOtpReq = new NextRequest("http://localhost:3000/api/v1/host/kyc/verify-aadhaar", {
    method: "POST",
    body: JSON.stringify({ aadhaarNumber: "123456789012", action: "request_otp" }),
  });
  const aadhaarOtpRes = await kycAadhaarPost(aadhaarOtpReq);
  assert.equal(aadhaarOtpRes.status, 200);

  const aadhaarVerifReq = new NextRequest("http://localhost:3000/api/v1/host/kyc/verify-aadhaar", {
    method: "POST",
    body: JSON.stringify({ userId, aadhaarNumber: "123456789012", otp: "123456" }),
  });
  const aadhaarVerifRes = await kycAadhaarPost(aadhaarVerifReq);
  assert.equal(aadhaarVerifRes.status, 200);

  // 7. Host KYC PAN verify
  const panReq = new NextRequest("http://localhost:3000/api/v1/host/kyc/verify-pan", {
    method: "POST",
    body: JSON.stringify({ userId, panNumber: "ABCDE1234F", fullName: "Tanya Sharma" }),
  });
  const panRes = await kycPanPost(panReq);
  assert.equal(panRes.status, 200);

  // 8. Events GET
  const eventsListReq = new NextRequest("http://localhost:3000/api/v1/events");
  const eventsListRes = await eventsGet(eventsListReq);
  assert.equal(eventsListRes.status, 200);
  const eventsJson = await eventsListRes.json();
  assert.ok(eventsJson.data.length > 0);

  // 9. Events POST by verified host
  const newEventData = {
    id: "tanya-weekend-jam",
    title: "Tanya's Living Room Jam",
    category: "Music",
    area: "Indiranagar",
    city: "Bengaluru",
    date: "2026-11-28",
    time: "17:00",
    end: "20:00",
    capacity: 4,
    host: userId,
    description: "Acoustic strings & tea",
    rules: "Alcohol-free",
    address: "Secret Flat 4B",
    color: "amber",
    symbol: "record",
    joinMode: "open" as const,
  };
  const eventCreateReq = new NextRequest("http://localhost:3000/api/v1/events", {
    method: "POST",
    body: JSON.stringify(newEventData),
  });
  const eventCreateRes = await eventsPost(eventCreateReq);
  assert.equal(eventCreateRes.status, 201);

  // 10. Event Detail GET (public viewer gets masked address; host gets exact address)
  const detailPublicReq = new NextRequest("http://localhost:3000/api/v1/events/tanya-weekend-jam");
  const detailPublicRes = await eventDetailGet(detailPublicReq, {
    params: Promise.resolve({ id: "tanya-weekend-jam" }),
  });
  const detailPublicJson = await detailPublicRes.json();
  assert.match(detailPublicJson.data.address, /hidden|revealed/i);

  const detailHostReq = new NextRequest(`http://localhost:3000/api/v1/events/tanya-weekend-jam?userId=${userId}`);
  const detailHostRes = await eventDetailGet(detailHostReq, {
    params: Promise.resolve({ id: "tanya-weekend-jam" }),
  });
  const detailHostJson = await detailHostRes.json();
  assert.equal(detailHostJson.data.address, "Secret Flat 4B");

  // 11. Event Quota GET
  const quotaReq = new NextRequest("http://localhost:3000/api/v1/events/tanya-weekend-jam/quota");
  const quotaRes = await eventQuotaGet(quotaReq, {
    params: Promise.resolve({ id: "tanya-weekend-jam" }),
  });
  assert.equal(quotaRes.status, 200);

  // 12. RSVP POST for guest
  const guestUser = {
    id: crypto.randomUUID(),
    phone: "9876500099",
    name: "Kabir Roy",
    email: "kabir@gmail.com",
    verified: true,
    hostVerified: false,
  };
  store.saveProfile(guestUser);

  const rsvpReq = new NextRequest("http://localhost:3000/api/v1/events/tanya-weekend-jam/rsvp", {
    method: "POST",
    body: JSON.stringify({ userId: guestUser.id, gender: "male", note: "Excited to join!" }),
  });
  const rsvpRes = await eventRsvpPost(rsvpReq, {
    params: Promise.resolve({ id: "tanya-weekend-jam" }),
  });
  assert.equal(rsvpRes.status, 200);
  const rsvpJson = await rsvpRes.json();
  assert.equal(rsvpJson.data.status, "confirmed");
  const qrToken = rsvpJson.data.qrToken;
  assert.ok(qrToken);

  // 13. Organizer Roster GET
  const rosterReq = new NextRequest(`http://localhost:3000/api/v1/organizer/events/tanya-weekend-jam/roster?hostUserId=${userId}`);
  const rosterRes = await rosterGet(rosterReq, {
    params: Promise.resolve({ id: "tanya-weekend-jam" }),
  });
  assert.equal(rosterRes.status, 200);
  const rosterJson = await rosterRes.json();
  assert.equal(rosterJson.data.counts.confirmed, 1);

  // 14. Organizer Check-in POST
  const checkInReq = new NextRequest("http://localhost:3000/api/v1/organizer/check-in", {
    method: "POST",
    body: JSON.stringify({
      eventId: "tanya-weekend-jam",
      hostUserId: userId,
      qrToken,
    }),
  });
  const checkInRes = await checkInPost(checkInReq);
  assert.equal(checkInRes.status, 200);

  // Re-check-in fails (one-use protection)
  const dupCheckInRes = await checkInPost(
    new NextRequest("http://localhost:3000/api/v1/organizer/check-in", {
      method: "POST",
      body: JSON.stringify({
        eventId: "tanya-weekend-jam",
        hostUserId: userId,
        qrToken,
      }),
    }),
  );
  assert.equal(dupCheckInRes.status, 409);

  // 15. Event RSVP Cancellation
  const cancelReq = new NextRequest("http://localhost:3000/api/v1/events/tanya-weekend-jam/cancel", {
    method: "POST",
    body: JSON.stringify({ userId: guestUser.id }),
  });
  const cancelRes = await eventCancelPost(cancelReq, {
    params: Promise.resolve({ id: "tanya-weekend-jam" }),
  });
  assert.equal(cancelRes.status, 200);

  // 16. Database State Route
  const { GET: stateGet } = await import("@/app/api/v1/state/route");
  const stateRes = await stateGet();
  assert.equal(stateRes.status, 200);
  const stateJson = await stateRes.json();
  assert.ok(Array.isArray(stateJson.data.events));
  assert.ok(Array.isArray(stateJson.data.requests));

  // 17. Room Messages Route
  const { GET: messagesGet, POST: messagesPost } = await import(
    "@/app/api/v1/events/[id]/messages/route"
  );
  const msgPostRes = await messagesPost(
    new NextRequest("http://localhost:3000/api/v1/events/tanya-weekend-jam/messages", {
      method: "POST",
      body: JSON.stringify({ user: userId, text: "Welcome to the jam session!" }),
    }),
    { params: Promise.resolve({ id: "tanya-weekend-jam" }) },
  );
  assert.equal(msgPostRes.status, 201);

  const msgGetRes = await messagesGet(
    new NextRequest("http://localhost:3000/api/v1/events/tanya-weekend-jam/messages"),
    { params: Promise.resolve({ id: "tanya-weekend-jam" }) },
  );
  assert.equal(msgGetRes.status, 200);
  const msgJson = await msgGetRes.json();
  assert.ok(msgJson.data.some((m: any) => m.text === "Welcome to the jam session!"));

  // 18. Reviews Route
  const { GET: reviewsGet, POST: reviewsPost } = await import(
    "@/app/api/v1/events/[id]/reviews/route"
  );
  const revPostRes = await reviewsPost(
    new NextRequest("http://localhost:3000/api/v1/events/tanya-weekend-jam/reviews", {
      method: "POST",
      body: JSON.stringify({
        from: guestUser.id,
        to: userId,
        rating: 5,
        tags: ["Good listener", "Punctual"],
      }),
    }),
    { params: Promise.resolve({ id: "tanya-weekend-jam" }) },
  );
  assert.equal(revPostRes.status, 201);

  // 19. Request Status Route
  const { POST: requestStatusPost } = await import(
    "@/app/api/v1/requests/[id]/status/route"
  );
  const reqStatusRes = await requestStatusPost(
    new NextRequest("http://localhost:3000/api/v1/requests/sample-r/status", {
      method: "POST",
      body: JSON.stringify({ status: "approved" }),
    }),
    { params: Promise.resolve({ id: "sample-r" }) },
  );
  assert.equal(reqStatusRes.status, 200);

  // 20. Payment Checkout Route
  const { POST: paymentCheckoutPost } = await import(
    "@/app/api/v1/payments/checkout/route"
  );
  const payRes = await paymentCheckoutPost(
    new NextRequest("http://localhost:3000/api/v1/payments/checkout", {
      method: "POST",
      body: JSON.stringify({
        eventId: "tanya-weekend-jam",
        userId: guestUser.id,
        amount: 350,
        paymentMethod: "upi",
        note: "Excited to jam!",
      }),
    }),
  );
  assert.equal(payRes.status, 200);
  const payJson = await payRes.json();
  assert.equal(payJson.success, true);
  assert.equal(payJson.data.status, "paid");
  assert.ok(payJson.data.transactionId.startsWith("MF-TXN-"));
});



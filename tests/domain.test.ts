import { test } from "node:test";
import assert from "node:assert/strict";
import {
  seed,
  applyRequest,
  decide,
  roomAccess,
  checkIn,
  addReview,
  createEvent,
  validateEvent,
  parseState,
} from "../lib/domain";
test("request, approval, access, one-use check-in, blind-review pair, removal", () => {
  let s = applyRequest(
    structuredClone(seed),
    "sunday-table",
    "You",
    "Hello",
    "r1",
    "t1",
  );
  assert.equal(roomAccess(s, "sunday-table", "You"), false);
  assert.throws(() => decide(s, "r1", "Other", "approved"));
  s = decide(s, "r1", "Mira", "approved");
  assert.equal(roomAccess(s, "sunday-table", "You"), true);
  s = checkIn(s, "t1", "sunday-table", "Mira");
  assert.throws(() => checkIn(s, "t1", "sunday-table", "Mira"));
  s = addReview(s, {
    eventId: "sunday-table",
    from: "You",
    to: "Mira",
    rating: 5,
    tags: ["Welcoming"],
  });
  assert.throws(() =>
    addReview(s, {
      eventId: "sunday-table",
      from: "Other",
      to: "Mira",
      rating: 5,
      tags: [],
    }),
  );
  s = decide(s, "r1", "Mira", "removed");
  assert.equal(roomAccess(s, "sunday-table", "You"), false);
  assert.throws(() => checkIn(s, "t1", "sunday-table", "Mira"));
});
test("duplicate applications and full capacity fail", () => {
  let s = applyRequest(
    structuredClone(seed),
    "sunday-table",
    "You",
    "Hi",
    "r1",
    "t1",
  );
  assert.throws(() =>
    applyRequest(s, "sunday-table", "You", "Again", "r2", "t2"),
  );
  s.events[0].capacity = 0;
  assert.throws(() => decide(s, "r1", "Mira", "approved"));
});
test("ratings require attendance, valid stars and supported tags", () => {
  const review = {
    eventId: "sunday-table",
    from: "Dev",
    to: "Mira",
    rating: 5,
    tags: [] as string[],
  };
  assert.throws(() => addReview(seed, review));
  let s = decide(structuredClone(seed), "sample-r", "Mira", "approved");
  assert.throws(() => addReview(s, review));
  s = checkIn(s, "sample-dev-token", "sunday-table", "Mira");
  for (const rating of [0, 6, 2.5, NaN, Infinity])
    assert.throws(() => addReview(s, { ...review, rating }));
  assert.throws(() => addReview(s, { ...review, tags: ["Unsupported tag"] }));
  assert.throws(() => addReview(s, { ...review, to: "Dev" }));
  for (const rating of [1, 5])
    assert.equal(addReview(s, { ...review, rating }).reviews[0].rating, rating);
  const submitted = addReview(s, review);
  assert.throws(() => addReview(submitted, review));
});

test("last available seat closes requests and cancellation reopens capacity", async () => {
  const { approvedCount, cancelRequest } = await import("../lib/domain");
  let s = structuredClone(seed);
  s.events[0].capacity = 2;
  s = decide(s, "sample-r", "Mira", "approved");
  s = applyRequest(s, "sunday-table", "You", "Hello", "r1", "token1");
  s = applyRequest(s, "sunday-table", "Arjun", "Hello", "r2", "token2");
  s = decide(s, "r1", "Mira", "approved");
  assert.equal(approvedCount(s, "sunday-table"), 2);
  assert.throws(() => decide(s, "r2", "Mira", "approved"));
  assert.throws(() =>
    applyRequest(s, "sunday-table", "Neha", "Hello", "r3", "token3"),
  );
  s = cancelRequest(s, "r1", "You");
  assert.equal(approvedCount(s, "sunday-table"), 1);
  s = decide(s, "r2", "Mira", "approved");
  assert.equal(approvedCount(s, "sunday-table"), 2);
  assert.equal(s.requests.find((r) => r.id === "r1")?.token, "");
});

test("saved state and event boundaries reject malformed data", async () => {
  const { parseState, validateEvent, createEvent } =
    await import("../lib/domain");
  assert.deepEqual(parseState(JSON.stringify(seed)), seed);
  assert.throws(() => parseState('{"events":[]}'));
  assert.throws(() => parseState(JSON.stringify({ ...seed, requests: [{}] })));
  assert.throws(() => validateEvent({ ...seed.events[0], date: "2026-02-30" }));
  assert.throws(() =>
    createEvent(seed, { ...seed.events[0], id: "new", capacity: 21 }),
  );
  assert.throws(() =>
    createEvent(seed, { ...seed.events[0], id: "new", end: "15:00" }),
  );
  assert.throws(() =>
    createEvent(seed, { ...seed.events[0], id: "new", title: "   " }),
  );
});
test("QR renderer and scanner decoder agree", async () => {
  const QRCode = await import("qrcode"),
    { default: jsQR } = await import("jsqr");
  const token = "local-demo-entry-123";
  const qr = QRCode.create(token, { errorCorrectionLevel: "M" }),
    scale = 8,
    margin = 4,
    size = (qr.modules.size + margin * 2) * scale,
    data = new Uint8ClampedArray(size * size * 4).fill(255);
  for (let y = 0; y < qr.modules.size; y++)
    for (let x = 0; x < qr.modules.size; x++)
      if (qr.modules.get(y, x))
        for (let j = 0; j < scale; j++)
          for (let i = 0; i < scale; i++) {
            const k =
              (((y + margin) * scale + j) * size + (x + margin) * scale + i) *
              4;
            data[k] = data[k + 1] = data[k + 2] = 0;
          }
  assert.equal(jsQR(data, size, size)?.data, token);
});

test("demo auth rejects wrong OTP and minors; mock verification is explicit", async () => {
  const {
    verifyOtp,
    isAdult,
    validateProfile,
    demoProfiles,
    mockIdentityProvider,
    parseAuth,
    initialAuth,
  } = await import("../lib/auth");
  assert.throws(() => verifyOtp("000000"));
  assert.equal(verifyOtp("123456"), true);
  assert.equal(isAdult("2008-10-29"), true);
  assert.equal(isAdult("2008-10-30"), false);
  assert.equal(isAdult("2000-02-30"), false);
  validateProfile({ ...demoProfiles[0], email: "srinivas@gmail.com" });
  for (const email of [
    "bad",
    "a@@gmail.com",
    "a@",
    "a b@gmail.com",
    "a@gmail..com",
  ])
    assert.throws(() => validateProfile({ ...demoProfiles[0], email }));
  assert.equal(
    parseAuth(
      JSON.stringify({
        ...initialAuth,
        profiles: [{ ...demoProfiles[0], email: "srinivas@gmail.com" }],
      }),
    ).profiles[0].email,
    "srinivas@gmail.com",
  );
  await assert.rejects(() => mockIdentityProvider.verify(false));
  assert.equal((await mockIdentityProvider.verify(true)).verified, true);
  assert.deepEqual(parseAuth(JSON.stringify(initialAuth)), initialAuth);
});

test("cancellation revokes access/pass and re-request rotates credentials", async () => {
  const { cancelRequest, parseState } = await import("../lib/domain");
  let s = applyRequest(
    structuredClone(seed),
    "sunday-table",
    "You",
    "Hi",
    "r1",
    "old",
  );
  s = decide(s, "r1", "Mira", "approved");
  assert.throws(() => cancelRequest(s, "r1", "Other"));
  s = cancelRequest(s, "r1", "You");
  assert.equal(roomAccess(s, "sunday-table", "You"), false);
  assert.throws(() => checkIn(s, "old", "sunday-table", "Mira"));
  assert.throws(() => decide(s, "r1", "Mira", "approved"));
  assert.equal(
    parseState(JSON.stringify(s)).requests.find((r) => r.id === "r1")?.status,
    "cancelled",
  );
  s = applyRequest(s, "sunday-table", "You", "Again", "r2", "new");
  assert.equal(s.requests.filter((r) => r.user === "You").length, 1);
  assert.equal(s.requests.find((r) => r.user === "You")?.token, "new");
  s = decide(s, "r2", "Mira", "approved");
  s = checkIn(s, "new", "sunday-table", "Mira");
  assert.throws(() => cancelRequest(s, "r2", "You"));
});

test("reputation hides one-sided feedback and includes only reciprocal event pairs", async () => {
  const { reputation } = await import("../lib/domain");
  let s = structuredClone(seed);
  s = decide(s, "sample-r", "Mira", "approved");
  s = checkIn(s, "sample-dev-token", "sunday-table", "Mira");
  s = addReview(s, {
    eventId: "sunday-table",
    from: "Mira",
    to: "Dev",
    rating: 4,
    tags: ["Punctual"],
  });
  assert.deepEqual(reputation(s, "Dev"), { count: 0, average: null, tags: [] });
  s = addReview(s, {
    eventId: "sunday-table",
    from: "Dev",
    to: "Mira",
    rating: 5,
    tags: ["Welcoming"],
  });
  assert.deepEqual(reputation(s, "Dev"), {
    count: 1,
    average: "4.0",
    tags: ["Punctual"],
  });
  assert.deepEqual(reputation(s, "Mira"), {
    count: 1,
    average: "5.0",
    tags: ["Welcoming"],
  });
  assert.deepEqual(reputation(s, "You"), { count: 0, average: null, tags: [] });
});

test("saved accounts reject duplicate identities and blank ids", async () => {
  const { parseAuth, initialAuth } = await import("../lib/auth");
  for (const profiles of [
    [...initialAuth.profiles, initialAuth.profiles[0]],
    [{ ...initialAuth.profiles[0], id: "" }],
    [
      initialAuth.profiles[0],
      { ...initialAuth.profiles[1], id: initialAuth.profiles[0].id },
    ],
    [
      initialAuth.profiles[0],
      { ...initialAuth.profiles[1], phone: initialAuth.profiles[0].phone },
    ],
  ]) {
    assert.throws(() =>
      parseAuth(JSON.stringify({ profiles, activeId: null })),
    );
  }
});

test("synthetic malformed saved requests reject ambiguous ids, guests and pass tokens", async () => {
  const { parseState, cancelRequest } = await import("../lib/domain");
  const r = seed.requests[0];
  for (const requests of [
    [r, { ...r, user: "You" }],
    [r, { ...r, id: "other", token: "other" }],
    [r, { ...r, id: "other", user: "You" }],
    [{ ...r, id: "" }],
    [{ ...r, token: "" }],
  ])
    assert.throws(
      () => parseState(JSON.stringify({ ...seed, requests })),
      /Ambiguous saved requests/,
    );
  const cancelled = cancelRequest(structuredClone(seed), "sample-r", "Dev");
  assert.deepEqual(parseState(JSON.stringify(cancelled)), cancelled);
});

test("local signup accepts any ten-digit phone and restores its session", async () => {
  const { validateProfile, parseAuth, demoProfiles } =
    await import("../lib/auth");
  const p = { ...demoProfiles[0], id: "new-phone", phone: "9876543210" };
  validateProfile(p);
  assert.equal(
    parseAuth(JSON.stringify({ profiles: [p], activeId: p.id })).profiles[0]
      .phone,
    p.phone,
  );
  for (const phone of ["123", "12345678901", "abcdefghij"])
    assert.throws(() => validateProfile({ ...p, phone }));
});

test("gathering age restriction is optional and profile validation has no global age gate", async () => {
  const { validateProfile, demoProfiles } = await import("../lib/auth");
  validateProfile({ ...demoProfiles[0], dob: undefined });
  validateProfile({ ...demoProfiles[0], dob: "2012-01-01" });
  assert.equal(seed.events[0].adultsOnly, undefined);
  assert.equal(seed.events[1].adultsOnly, true);
  const s = createEvent(seed, {
    ...seed.events[0],
    id: "restricted-new",
    adultsOnly: true,
  });
  assert.equal(
    parseState(JSON.stringify(s)).events.find((e) => e.id === "restricted-new")!
      .adultsOnly,
    true,
  );
  assert.throws(() =>
    createEvent(seed, {
      ...seed.events[0],
      id: "invalid-age",
      adultsOnly: "yes" as unknown as boolean,
    }),
  );
});

test("city-centre distances are symmetric and nearby cities remain distinct", async () => {
  const { distanceKm, cityDistance } = await import("../lib/location");
  const a = { latitude: 19.073, longitude: 72.883 },
    b = { latitude: 12.972, longitude: 77.594 };
  assert.equal(distanceKm(a, a), 0);
  assert.ok(Math.abs(distanceKm(a, b) - distanceKm(b, a)) < 0.001);
  assert.ok(cityDistance(a, "Mumbai")! < 1);
  assert.ok(cityDistance(a, "Bengaluru")! > 500);
  assert.equal(cityDistance(a, "Tokyo"), null);
});

test("host creation accepts only listed Indian cities while search supports state and aliases", async () => {
  const { findCity, searchCities, indianCities, cityValue, sameCity } =
    await import("../lib/cities");
  assert.ok(indianCities.length > 3000);
  for (const city of indianCities)
    assert.equal(findCity(cityValue(city))?.id, city.id);
  assert.equal(sameCity("Mumbai", "Mumbai, Maharashtra"), true);
  assert.equal(findCity("London"), undefined);
  assert.equal(findCity("Pune")?.state, "Maharashtra");
  assert.ok(searchCities("Karnataka").some((c) => c.name === "Bengaluru"));
  assert.throws(
    () =>
      createEvent(seed, { ...seed.events[0], id: "foreign", city: "London" }),
    /Indian city/,
  );
  assert.equal(
    createEvent(seed, {
      ...seed.events[0],
      id: "pune",
      city: "Pune",
    }).events.at(-1)?.city,
    "Pune",
  );
});

test("Pune additions migrate once and use public neighbourhood centres near AIT", async () => {
  const { parseState, approvedCount } = await import("../lib/domain");
  const { gatheringDistance } = await import("../lib/location");
  const pune = seed.events.filter((e) => e.city === "Pune");
  assert.equal(pune.length, 7);
  const old = structuredClone(seed);
  old.events = old.events.filter((e) => e.city !== "Pune");
  old.requests = old.requests.filter((r) =>
    old.events.some((e) => e.id === r.eventId),
  );
  old.messages = old.messages.filter((m) =>
    old.events.some((e) => e.id === m.eventId),
  );
  const restored = parseState(JSON.stringify(old));
  assert.equal(restored.events.length, seed.events.length);
  assert.equal(
    parseState(JSON.stringify(restored)).events.length,
    seed.events.length,
  );
  for (const e of pune) {
    assert.ok(
      gatheringDistance({ latitude: 18.607, longitude: 73.875 }, e)! < 10,
    );
    assert.ok(approvedCount(seed, e.id) > 0);
    assert.ok(approvedCount(seed, e.id) < e.capacity);
    assert.ok(e.address.startsWith(e.area));
  }
});

test("open joining grants a pass only when capacity and host conditions allow it", async () => {
  const { checkConditions } = await import("../lib/conditions");
  const e = {
    ...seed.events[0],
    joinMode: "open" as const,
    conditions: {
      minAge: 21 as const,
      studentsOnly: true,
      womenOnly: true,
      profileRequired: true,
      note: "Bring your project",
    },
  };
  const s = { ...structuredClone(seed), events: [e, ...seed.events.slice(1)] };
  const answers = {
    age: 22,
    student: "yes",
    woman: "yes",
    profileComplete: true,
    response: "I will bring my project",
  };
  assert.throws(
    () => applyRequest(s, e.id, "You", "Hello", "open1", "t1"),
    /21/,
  );
  assert.throws(() => checkConditions(e, { ...answers, age: 20 }), /21/);
  assert.throws(
    () => checkConditions(e, { ...answers, student: "no" }),
    /students/,
  );
  assert.throws(() => checkConditions(e, { ...answers, woman: "no" }), /women/);
  assert.throws(
    () => checkConditions(e, { ...answers, profileComplete: false }),
    /profile/,
  );
  assert.throws(
    () => checkConditions(e, { ...answers, response: "" }),
    /response/,
  );
  const joined = applyRequest(s, e.id, "You", "Hello", "open1", "t1", answers);
  assert.equal(
    joined.requests.find((r) => r.id === "open1")?.status,
    "approved",
  );
  assert.equal(joined.requests.find((r) => r.id === "open1")?.token, "t1");
});

test("joining keeps long introductions and answers intact and rejects invalid declared ages", async () => {
  const { checkConditions } = await import("../lib/conditions");
  const event = {
    ...seed.events[0],
    joinMode: "open" as const,
    conditions: { minAge: 21 as const },
  };
  for (const age of [20, 21.5, 121, NaN, Infinity])
    assert.throws(() => checkConditions(event, { age }), /age/);
  for (const age of [21, 120])
    assert.doesNotThrow(() => checkConditions(event, { age }));
  const state = {
    ...structuredClone(seed),
    events: [event, ...seed.events.slice(1)],
  };
  const note =
    "x".repeat(300) +
    "\nAge: 25 (self-declared); Student (self-declared); Woman (self-declared); Host note response: " +
    "y".repeat(150);
  const joined = applyRequest(
    state,
    event.id,
    "You",
    note,
    "full-note",
    "full-token",
    { age: 25 },
  );
  assert.equal(joined.requests.find((r) => r.id === "full-note")?.note, note);
  assert.equal(
    parseState(JSON.stringify(joined)).requests.find(
      (r) => r.id === "full-note",
    )?.note,
    note,
  );
});

test("paid seed prices validate and joining records host collection without charging", () => {
  const event = seed.events.find((e) => e.id === "bhosari-badminton")!;
  assert.equal(event.priceInr, 350);
  const next = applyRequest(
    seed,
    event.id,
    "You",
    "Hello",
    "paid-request",
    "paid-token",
  );
  assert.equal(
    next.requests.find((r) => r.id === "paid-request")?.paymentStatus,
    "pay-at-venue",
  );
  for (const priceInr of [-1, 1.5, Infinity, 100001])
    assert.throws(() => validateEvent({ ...event, priceInr }), /price/);
});

test("paid last-seat cancellation releases capacity and rejoining never records a charge", async () => {
  const { approvedCount, cancelRequest } = await import("../lib/domain");
  const s = structuredClone(seed),
    event = s.events.find((e) => e.id === "bhosari-badminton")!;
  event.capacity = approvedCount(s, event.id) + 1;
  const joined = applyRequest(
    s,
    event.id,
    "You",
    "Hello",
    "paid-last",
    "paid-last-token",
  );
  assert.equal(approvedCount(joined, event.id), event.capacity);
  assert.throws(
    () =>
      applyRequest(
        joined,
        event.id,
        "Dev",
        "Hello",
        "paid-full",
        "paid-full-token",
      ),
    /full/,
  );
  const cancelled = cancelRequest(joined, "paid-last", "You");
  assert.equal(approvedCount(cancelled, event.id), event.capacity - 1);
  assert.equal(cancelled.requests.find((r) => r.id === "paid-last")?.token, "");
  const again = applyRequest(
    cancelled,
    event.id,
    "You",
    "Hello again",
    "paid-again",
    "paid-new-token",
  );
  const request = again.requests.find((r) => r.id === "paid-again")!;
  assert.equal(request.paymentStatus, "pay-at-venue");
  assert.equal(request.status, "approved");
  assert.equal(
    again.requests.filter((r) => r.eventId === event.id && r.user === "You")
      .length,
    1,
  );
  assert.deepEqual(parseState(JSON.stringify(again)), again);
  assert.throws(
    () =>
      parseState(
        JSON.stringify({
          ...again,
          requests: again.requests.map((r) =>
            r.id === request.id ? { ...r, paymentStatus: "unsupported_crypto" as any } : r,
          ),
        }),
      ),
    /requests/,
  );
});

test("local accounts beyond old twenty-profile cap survive reload and migration stays idempotent", async () => {
  const { parseAuth, initialAuth, MAX_LOCAL_PROFILES } =
    await import("../lib/auth");
  const profiles = structuredClone(initialAuth.profiles);
  for (let i = profiles.length; i < 25; i++)
    profiles.push({
      id: `local-${i}`,
      name: `Local ${i}`,
      phone: String(9100000000 + i),
      email: `local${i}@example.com`,
      verified: true,
      hostVerified: false,
    });
  const auth = { profiles, activeId: profiles[24].id };
  assert.deepEqual(parseAuth(JSON.stringify(auth)), auth);
  assert.deepEqual(
    parseAuth(JSON.stringify(parseAuth(JSON.stringify(auth)))),
    auth,
  );
  const overflow = structuredClone(profiles);
  while (overflow.length <= MAX_LOCAL_PROFILES) {
    let i = overflow.length;
    overflow.push({
      ...profiles[0],
      id: `extra-${i}`,
      phone: String(9200000000 + i),
    });
  }
  assert.throws(
    () => parseAuth(JSON.stringify({ profiles: overflow, activeId: null })),
    /accounts|limit/,
  );
});

test("gathering creation stops before exceeding saved activity capacity", () => {
  let state = structuredClone(seed);
  for (let i = state.events.length; i < 199; i++)
    state = createEvent(state, {
      ...seed.events[0],
      id: `capacity-${i}`,
      city: "Pune",
    });
  const last = createEvent(state, {
    ...seed.events[0],
    id: "capacity-last",
    city: "Pune",
  });
  assert.equal(last.events.length, 200);
  assert.deepEqual(parseState(JSON.stringify(last)), last);
  assert.throws(
    () =>
      createEvent(last, {
        ...seed.events[0],
        id: "over-capacity",
        city: "Pune",
      }),
    /limit of 200 gatherings/,
  );
  assert.equal(last.events.length, 200);
  assert.deepEqual(parseState(JSON.stringify(last)), last);
});

test("activity collection limits reject overflow without changing saved state", async () => {
  const { validateActivitySize } = await import("../lib/domain");
  for (const [key, maximum, item] of [
    ["requests", 2000, seed.requests[0]],
    ["messages", 5000, seed.messages[0]],
    [
      "reviews",
      4000,
      { eventId: "sunday-table", from: "Mira", to: "Dev", rating: 5, tags: [] },
    ],
    [
      "reports",
      1000,
      { eventId: "sunday-table", user: "Mira", reason: "Local check" },
    ],
  ] as const) {
    const state = structuredClone(seed);
    (state[key] as unknown[]) = Array.from({ length: maximum }, (_, i) => ({
      ...item,
      id: `boundary-${i}`,
      user: `guest-${i}`,
      token: `token-${i}`,
    }));
    validateActivitySize(state);
    const proposed = { ...state, [key]: [...state[key], item] };
    assert.throws(() => validateActivitySize(proposed), /too large/);
    assert.equal(state[key].length, maximum);
    assert.equal(parseState(JSON.stringify(state))[key].length, maximum);
  }
});

test("seed migration preserves full saved collections and stays reloadable", () => {
  for (const collection of ["events", "requests", "messages"] as const) {
    const state = structuredClone(seed);
    state.events = state.events.filter((e) => e.id !== "dighi-code");
    state.requests = state.requests.filter((r) => r.eventId !== "dighi-code");
    state.messages = state.messages.filter((m) => m.eventId !== "dighi-code");
    if (collection === "events")
      while (state.events.length < 200)
        state.events.push({
          ...seed.events[0],
          id: `old-${state.events.length}`,
          city: "Pune",
        });
    if (collection === "requests")
      state.requests = Array.from({ length: 2000 }, (_, i) => ({
        ...seed.requests[0],
        id: `old-${i}`,
        user: `guest-${i}`,
        token: `token-${i}`,
      }));
    if (collection === "messages")
      state.messages = Array.from({ length: 5000 }, (_, i) => ({
        ...seed.messages[0],
        id: `old-${i}`,
        eventId: "sunday-table",
      }));
    const migrated = parseState(JSON.stringify(state));
    assert.deepEqual(migrated, state);
    assert.deepEqual(parseState(JSON.stringify(migrated)), state);
  }
});

test("seed migration uses one remaining slot without duplicating the next load", () => {
  const state = structuredClone(seed);
  state.events = state.events.filter((e) => e.city !== "Pune");
  state.requests = state.requests.filter((r) =>
    state.events.some((e) => e.id === r.eventId),
  );
  state.messages = state.messages.filter((m) =>
    state.events.some((e) => e.id === m.eventId),
  );
  while (state.events.length < 199)
    state.events.push({
      ...seed.events[0],
      id: `old-${state.events.length}`,
      city: "Bengaluru",
    });
  const migrated = parseState(JSON.stringify(state));
  assert.equal(migrated.events.length, 200);
  assert.equal(migrated.events.filter((e) => e.city === "Pune").length, 1);
  assert.deepEqual(parseState(JSON.stringify(migrated)), migrated);
  for (const row of [...migrated.requests, ...migrated.messages])
    assert.ok(migrated.events.some((e) => e.id === row.eventId));
});

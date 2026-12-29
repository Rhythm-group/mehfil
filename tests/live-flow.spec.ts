import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";


const event = {
  id: "live-flow-event", title: "A small board game evening", category: "Board games",
  area: "Kothrud", city: "Pune", date: "2099-01-01", time: "18:00", end: "20:00",
  capacity: 6, host: "host-1", description: "Meet neighbours over a few games.",
  rules: "Be kind.", address: "Exact address is shared on the gathering day",
  color: "orange", symbol: "dice", joinMode: "approval", status: "published",
  hostInfo: { name: "Mira K.", verified: true, hosted: 4, rating: 4.8, ratingCount: 12 }, spotsLeft: 2,
};

type MockOptions = { reviews?: Array<Record<string, any>>; people?: Record<string, Record<string, any>>; blocked?: Array<{ id: string; name: string }>; requests?: Array<Record<string, unknown>>; email?: { verified: boolean }; notifications?: Array<Record<string, unknown>>; feedPageSize?: number; extraEvents?: Array<Record<string, unknown>>; drafts?: Array<Record<string, unknown>>; verificationAvailable?: boolean; messages?: Array<Record<string, unknown>>; members?: Array<Record<string, unknown>>; failFirstSend?: boolean; profileName?: string; gateway?: { available?: boolean; connected?: boolean; settling?: boolean }; hostVerified?: boolean };
const FRIEND_TOKEN = "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678";
const sent: { reviews?: Array<Record<string, any>>; edited?: Record<string, any>; deleted?: Record<string, unknown>; claimed?: boolean; claimBody?: Record<string, unknown>; droppedFriend?: boolean; personReport?: Record<string, unknown>; avatarUploads?: number; cancelled?: string; checkIns?: Array<Record<string, unknown>>; rsvp?: Record<string, unknown>; created?: Record<string, unknown>; markedRead?: boolean; verificationRequests?: number; emailPrefs?: Record<string, boolean>; checkout?: string; connectRequests?: number; settled?: Record<string, unknown>; decided?: Array<Record<string, unknown>>; calledOff?: string } = {};

async function mockLiveBackend(page: Page, signedIn: boolean, approvedHost = false, options: MockOptions = {}) {
  let profile = {
    id: "guest-1", phone: "+919000000001", name: options.profileName || (approvedHost ? "Mira" : "New member"),
    email: approvedHost ? "mira@example.com" : "", dob: approvedHost ? "1990-01-01" : undefined as string | undefined,
    verified: true, hostVerified: options.hostVerified ?? approvedHost,
    emailDelivery: Boolean(options.email), emailVerified: Boolean(options.email?.verified),
    emailPrefs: { updates: true, reminders: true, hostAlerts: true } as Record<string, boolean>,
  };
  let notifications: Array<Record<string, unknown>> = options.notifications || [];
  let following: string[] = [];
  let blocked = options.blocked || [];
  let events: Array<Record<string, any>> = [event, ...(options.extraEvents || [])];
  let drafts = options.drafts || [];
  let requests: Array<Record<string, any>> = options.requests || [];
  let messages: Array<Record<string, any>> = options.messages || [];
  let sendAttempts = 0;
  let reviews = options.reviews || [];
  const gateway = { available: true, connected: false, ...(options.gateway || {}) };
  if (signedIn) {
    await page.addInitScript(() => {
      // Once per tab, so that signing out lasts when the next page loads.
      if (sessionStorage.getItem("mock-signed-in")) return;
      sessionStorage.setItem("mock-signed-in", "1");
      localStorage.setItem("sb-mock-auth-token", JSON.stringify({
        access_token: "test-access-token", refresh_token: "test-refresh-token", token_type: "bearer",
        expires_at: 4102444800, expires_in: 3600,
        user: { id: "guest-1", aud: "authenticated", role: "authenticated", phone: "+919000000001" },
      }));
    });
  }
  await page.route("**/api/v1/**", async (route) => {
    // The app calls the API with a trailing slash; compare paths without it.
    const pathname = new URL(route.request().url()).pathname.replace(/\/+$/, "");
    const method = route.request().method();
    const reply = (data: unknown) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data }) });
    if (pathname === "/api/v1/cities") {
      const q = (new URL(route.request().url()).searchParams.get("q") || "").toLowerCase();
      return reply(q.startsWith("pun") ? [{ name: "Pune", state: "Maharashtra", value: "Pune" }] : []);
    }
    if (pathname === "/api/v1/state") return reply({ events, requests, notifications, following, blocked });
    const people = /^\/api\/v1\/people\/([^/]+)(?:\/(follow|block|report))?$/.exec(pathname);
    if (people) {
      const [, personId, action] = people;
      const person = options.people?.[personId];
      if (!person) return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ success: false, error: "Person not found" }) });
      if (!action) return reply({ interests: [], attended: 0, hosted: 0, ratingCount: 0, followers: 0, upcoming: [], host: false, ...person, id: personId, following: following.includes(personId), blockedByMe: blocked.some((b) => b.id === personId) });
      if (action === "follow") following = method === "POST" ? [...following, personId] : following.filter((f) => f !== personId);
      if (action === "block") {
        blocked = method === "POST" ? [...blocked, { id: personId, name: person.name }] : blocked.filter((b) => b.id !== personId);
        following = following.filter((f) => f !== personId);
      }
      if (action === "report") sent.personReport = { personId, ...JSON.parse(route.request().postData() || "{}") };
      return reply({ ok: true });
    }
    if (pathname === "/api/v1/uploads/cover" && method === "POST") return reply({ url: "https://mock.supabase.co/storage/v1/object/public/event-covers/guest-1/cover.jpg" });
    if (pathname === "/api/v1/uploads/avatar") {
      profile = { ...profile, avatar: method === "POST" ? "https://mock.supabase.co/storage/v1/object/public/avatars/guest-1/photo.jpg" : undefined } as typeof profile;
      sent.avatarUploads = (sent.avatarUploads || 0) + (method === "POST" ? 1 : 0);
      return reply(profile);
    }
    if (pathname === "/api/v1/notifications/read" && method === "POST") {
      sent.markedRead = true;
      notifications = notifications.map((n) => ({ ...n, read: true }));
      return reply({ read: true });
    }
    if (pathname === "/api/v1/users/me/email-verification" && method === "POST") { sent.verificationRequests = (sent.verificationRequests || 0) + 1; return reply({ sent: true }); }
    if (pathname === "/api/v1/events/cities") {
      if (route.request().headers().authorization) throw new Error("The city list was requested with a sign-in token");
      const counts = new Map<string, number>();
      for (const item of events) if (item.city) counts.set(item.city, (counts.get(item.city) || 0) + 1);
      return reply([...counts].map(([city, gatherings]) => ({ city, gatherings })).sort((a, b) => b.gatherings - a.gatherings));
    }
    if (pathname === "/api/v1/events" && method === "GET") {
      // The public feed: filtered on the server and paged by cursor. It must never carry the sign-in token.
      if (route.request().headers().authorization) throw new Error("The public feed was requested with a sign-in token");
      const params = new URL(route.request().url()).searchParams;
      const q = (params.get("q") || "").toLowerCase();
      const category = params.get("category");
      const city = params.get("city");
      const matches = events.filter((item) => item.status !== "cancelled" &&
        (!city || item.city === city) &&
        (!category || item.category === category || (category === "Games" && ["Board games", "Chess"].includes(item.category))) &&
        (!q || `${item.title} ${item.description} ${item.area} ${item.city}`.toLowerCase().includes(q)));
      const size = options.feedPageSize || 24;
      const start = Number(params.get("cursor") || 0);
      return reply({ items: matches.slice(start, start + size), nextCursor: start + size < matches.length ? String(start + size) : null });
    }
    if (pathname === "/api/v1/users/me" && method === "GET") return reply(profile);
    if (pathname === "/api/v1/users/me" && method === "PATCH") {
      const { emailPrefs, ...fields } = JSON.parse(route.request().postData() || "{}");
      if (emailPrefs) sent.emailPrefs = emailPrefs;
      profile = { ...profile, ...fields, emailPrefs: { ...profile.emailPrefs, ...(emailPrefs || {}) } };
      return reply(profile);
    }
    if (pathname === "/api/v1/host/verification" && method === "GET") {
      return reply({ verified: profile.hostVerified, maskedId: profile.hostVerified ? "XXXX XXXX 1234" : null, verifiedName: null, available: options.verificationAvailable ?? true });
    }
    if (pathname === "/api/v1/host/verification" && method === "POST") {
      profile = { ...profile, hostVerified: true }; // Stands in for the DigiLocker round trip.
      return reply({ url: "/host/?verification=verified" });
    }
    if (pathname === "/api/v1/host/drafts" && method === "GET") return reply(drafts);
    if (pathname === "/api/v1/host/payments" && method === "GET") {
      return reply({ available: gateway.available, connected: gateway.connected, account: gateway.connected ? "…a1b2c3" : null, mode: gateway.connected ? "test" : null });
    }
    if (pathname === "/api/v1/host/payments/disconnect" && method === "POST") {
      if (gateway.settling) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ success: false, error: "Guests have online payments or refunds in progress for your gatherings. Disconnect after they're settled." }) });
      gateway.connected = false;
      return reply({ connected: false });
    }
    if (pathname === "/api/v1/host/drafts" && method === "POST") {
      const { id, data } = JSON.parse(route.request().postData() || "{}");
      const draft = { id: id || "draft-1", data, updatedAt: new Date().toISOString() };
      drafts = [...drafts.filter((d) => d.id !== draft.id), draft];
      return reply(draft);
    }
    if (pathname === "/api/v1/host/payments/connect" && method === "POST") {
      sent.connectRequests = (sent.connectRequests || 0) + 1;
      return reply({ url: "https://auth.razorpay.test/authorize?state=x" });
    }
    const checkout = /^\/api\/v1\/events\/([^/]+)\/checkout$/.exec(pathname);
    if (checkout && method === "POST") {
      sent.checkout = checkout[1];
      return reply({ url: `https://rzp.test/pay/${checkout[1]}` });
    }
    const settle = /^\/api\/v1\/requests\/([^/]+)\/payment$/.exec(pathname);
    if (settle && method === "POST") {
      const { action } = JSON.parse(route.request().postData() || "{}");
      sent.settled = { requestId: settle[1], action };
      const next = { received: "received", refunded: "refunded" }[action as string];
      requests = requests.map((r) => r.id === settle[1] ? { ...r, payment: { ...r.payment, status: next, ...(action === "received" ? { method: "cash" } : {}) } } : r);
      return reply({ payment: requests.find((r) => r.id === settle[1])?.payment });
    }
    const decision = /^\/api\/v1\/requests\/([^/]+)\/status$/.exec(pathname);
    if (decision && method === "POST") {
      const { status } = JSON.parse(route.request().postData() || "{}");
      sent.decided = [...(sent.decided || []), { requestId: decision[1], status }];
      const asked = requests.find((r) => r.id === decision[1])!;
      const places = events.find((e) => e.id === asked.eventId)!.capacity - 1;
      const taken = requests.filter((r) => r.eventId === asked.eventId && r.status === "approved").reduce((n, r) => n + (r.seats ?? 1), 0);
      const next = status === "approved" && taken + (asked.seats ?? 1) > places ? "waitlisted" : status;
      requests = requests.map((r) => r.id === asked.id || r.companionOf === asked.id ? { ...r, status: next } : r);
      return reply({ status: next });
    }
    const calledOff = /^\/api\/v1\/events\/([^/]+)\/cancel-event$/.exec(pathname);
    if (calledOff && method === "POST") {
      sent.calledOff = calledOff[1];
      events = events.map((e) => e.id === calledOff[1] ? { ...e, status: "cancelled" } : e);
      requests = requests.map((r) => r.eventId === calledOff[1] ? { ...r, status: "cancelled", payment: r.payment?.status === "received" ? { ...r.payment, status: "refund_due" } : undefined } : r);
      return reply({ cancelled: true });
    }
    if (pathname.startsWith("/api/v1/host/drafts/") && method === "DELETE") {
      drafts = drafts.filter((d) => !pathname.endsWith(String(d.id)));
      return reply({ deleted: true });
    }
    if (pathname === "/api/v1/events" && method === "POST") {
      const payload = JSON.parse(route.request().postData() || "{}");
      sent.created = payload;
      const created = { ...payload, id: "created-event", host: "guest-1", status: "published" };
      events = [...events, created];
      return reply(created);
    }
    const editing = events.find((item) => pathname === `/api/v1/events/${item.id}`);
    if (editing && method === "PATCH") {
      sent.edited = JSON.parse(route.request().postData() || "{}");
      events = events.map((e) => e === editing ? { ...e, ...sent.edited } : e);
      return reply({ event: events.find((e) => e.id === editing.id), changed: ["when", "where"], told: 2 });
    }
    if (pathname === "/api/v1/users/me/export") {
      return route.fulfill({ status: 200, contentType: "application/json", headers: { "Content-Disposition": 'attachment; filename="mehfil-data-2026-12-26.json"' }, body: JSON.stringify({ profile: { name: profile.name } }) });
    }
    if (pathname === "/api/v1/users/me/delete" && method === "POST") {
      sent.deleted = JSON.parse(route.request().postData() || "{}");
      return reply({ deleted: true });
    }
    const detail = events.find((item) => pathname === `/api/v1/events/${item.id}`);
    if (detail) return reply(detail);
    const quotaEvent = events.find((item) => pathname === `/api/v1/events/${item.id}/quota`);
    if (quotaEvent) return reply({ totalCapacity: quotaEvent.capacity - 1, totalTaken: requests.length, availableSpots: quotaEvent.capacity - 1 - requests.length });
    const rsvpEvent = events.find((item) => pathname === `/api/v1/events/${item.id}/rsvp`);
    if (rsvpEvent && method === "POST") {
      sent.rsvp = JSON.parse(route.request().postData() || "{}");
      const party = sent.rsvp?.bringFriend === true ? { seats: 2, friendToken: FRIEND_TOKEN } : { seats: 1 };
      requests = [{ id: "request-1", eventId: rsvpEvent.id, user: "guest-1", note: "Hello", status: "approved", token: "pass-1", checkedIn: false, ticketCode: "MF-123", ...party }];
      return reply({ status: "approved", request: requests[0] });
    }
    const cancelled = /^\/api\/v1\/events\/([^/]+)\/cancel$/.exec(pathname);
    if (cancelled && method === "POST") {
      sent.cancelled = cancelled[1];
      requests = requests.map((r) => r.eventId === cancelled[1] && r.user === "guest-1" ? { ...r, status: "cancelled" } : r);
      return reply({ cancelled: true });
    }
    const friendInvite = /^\/api\/v1\/friend-invites\/([0-9a-f]{40})(\/claim)?$/.exec(pathname);
    if (friendInvite) {
      if (friendInvite[1] !== FRIEND_TOKEN) return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ success: false, error: "This invite has already been used or is no longer valid" }) });
      if (!friendInvite[2]) return reply({ eventId: event.id, eventTitle: event.title, inviterName: "Aanya", status: "approved" });
      sent.claimed = true;
      sent.claimBody = JSON.parse(route.request().postData() || "{}");
      requests = [...requests, { id: "friend-req", eventId: event.id, user: "guest-1", note: "Coming as a friend", status: "approved", token: "pass-f", ticketCode: "MF-F1", checkedIn: false, seats: 0, companionOf: "inviter-req", partnerName: "Aanya" }];
      return reply({ request: requests[requests.length - 1], eventId: event.id });
    }
    const dropFriend = /^\/api\/v1\/events\/([^/]+)\/friend\/remove$/.exec(pathname);
    if (dropFriend && method === "POST") {
      sent.droppedFriend = true;
      requests = requests.map((r) => r.eventId === dropFriend[1] && r.user === "guest-1" ? { ...r, seats: 1, friendToken: undefined } : r);
      return reply({ ok: true });
    }
    if (pathname === "/api/v1/organizer/check-in" && method === "POST") {
      const body = JSON.parse(route.request().postData() || "{}");
      sent.checkIns = [...(sent.checkIns || []), body];
      const guest = body.requestId ? requests.find((r) => r.id === body.requestId)
        : requests.find((r) => body.qrToken && (r.token === body.qrToken || r.ticketCode === body.qrToken));
      if (!guest) return route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ success: false, error: "Invalid pass" }) });
      if (guest.checkedIn) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ success: false, error: "Pass already used" }) });
      requests = requests.map((r) => r === guest ? { ...r, checkedIn: true } : r);
      return reply({ checkedIn: true, guestId: guest.user });
    }
    if (pathname === `/api/v1/events/${event.id}/reports` && method === "POST") {
      return reply({ id: "report-1", status: "pending" });
    }
    const chat = /^\/api\/v1\/events\/([^/]+)\/(messages|room)(?:\/([^/]+))?$/.exec(pathname);
    if (chat) {
      const [, eventId, kind, messageId] = chat;
      const params = new URL(route.request().url()).searchParams;
      const now = new Date().toISOString();
      if (kind === "room") return reply({ members: options.members || [{ id: "host-1", name: "Mira", role: "host" }, { id: "guest-1", name: profile.name, role: "guest" }] });
      if (method === "GET") {
        const roomMessages = messages.filter((m) => m.eventId === eventId);
        if (params.get("since")) return reply({ items: [], syncToken: now });
        return reply({ items: roomMessages, nextCursor: null, syncToken: now, pinned: roomMessages.find((m) => m.pinnedAt && !m.deleted) || null });
      }
      if (method === "POST") {
        sendAttempts++;
        if (options.failFirstSend && sendAttempts === 1) {
          return route.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ success: false, error: "You're sending messages very quickly. Wait a moment and try again." }) });
        }
        const text = JSON.parse(route.request().postData() || "{}").text;
        // Always the newest, also when a test sets the page's clock far ahead of this one.
        const at = new Date(Math.max(Date.now(), ...messages.map((m) => Date.parse(m.createdAt) + 1000))).toISOString();
        const message = { id: `message-${messages.length + 1}`, eventId, user: "guest-1", text, senderName: profile.name, createdAt: at, updatedAt: at };
        messages = [...messages, message];
        return reply(message);
      }
      if (method === "PATCH" && messageId) {
        const { action } = JSON.parse(route.request().postData() || "{}");
        messages = messages.map((m) => {
          if (action === "pin") return m.id === messageId ? { ...m, pinnedAt: now } : { ...m, pinnedAt: undefined };
          if (m.id !== messageId) return m;
          if (action === "unpin") return { ...m, pinnedAt: undefined };
          return { ...m, deleted: true, text: "", pinnedAt: undefined, removedByHost: m.user !== "guest-1" };
        });
        return reply(messages.find((m) => m.id === messageId));
      }
    }
    const rating = /^\/api\/v1\/events\/([^/]+)\/reviews$/.exec(pathname);
    if (rating) {
      const mine = (r: Record<string, any>) => r.from === "guest-1";
      if (method === "POST") {
        const review = { eventId: rating[1], from: "guest-1", ...JSON.parse(route.request().postData() || "{}") };
        sent.reviews = [...(sent.reviews || []), review];
        reviews = [...reviews, review];
        return reply(review);
      }
      // As on the server: what someone said about you shows only once you've rated them too.
      return reply(reviews.filter((r) => r.eventId === rating[1] && (mine(r) || (r.to === "guest-1" && reviews.some((o) => mine(o) && o.eventId === r.eventId && o.to === r.from)))));
    }
    return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ success: false, error: "Missing mock route" }) });
  });
}

async function setUpProfile(page: Page) {
  await page.getByLabel("Name", { exact: true }).fill("Aanya");
  await page.getByLabel("Email", { exact: true }).fill("aanya@example.com");
  await page.getByLabel("Day").fill("1");
  await page.getByLabel("Month").selectOption("January");
  await page.getByLabel("Year").fill("2000");
  await page.getByRole("button", { name: "Save and continue" }).click();
}

/** Supabase's sign-in: 123456 is the right code. `refuse` makes the next request fail with that error. */
async function mockSignIn(page: Page) {
  const auth = { codesSent: 0, refuse: null as { status: number; body: Record<string, unknown> } | null };
  const json = (status: number, body: unknown) => ({ status, contentType: "application/json", body: JSON.stringify(body) });
  const refused = () => { const r = auth.refuse; auth.refuse = null; return r && json(r.status, r.body); };
  await page.route("https://mock.supabase.co/auth/v1/otp**", (route) => {
    const no = refused();
    if (!no) auth.codesSent++;
    return route.fulfill(no || json(200, {}));
  });
  await page.route("https://mock.supabase.co/auth/v1/verify**", (route) => {
    const no = refused();
    const { token } = JSON.parse(route.request().postData() || "{}");
    if (no || token !== "123456") return route.fulfill(no || json(403, { code: "otp_expired", message: "Token has expired or is invalid" }));
    return route.fulfill(json(200, { access_token: "test-access-token", refresh_token: "test-refresh-token", token_type: "bearer", expires_in: 3600, expires_at: 4102444800,
      user: { id: "guest-1", aud: "authenticated", role: "authenticated", phone: "+919876543210" } }));
  });
  return auth;
}

async function expectAccessible(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }))).toEqual([]);
}

test("visitors land on a page that shows what Mehfil is, and signed-in people skip it", async ({ page }) => {
  await mockLiveBackend(page, false);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Carrom on a terrace. One seat left." })).toBeVisible();
  await expect(page.getByRole("link", { name: "Join or sign in" })).toHaveAttribute("href", "/signin/");
  await expect(page.getByRole("link", { name: "See what's on" }).first()).toHaveAttribute("href", "#gatherings");
  await expect(page.getByRole("link", { name: /A small board game evening/ })).toBeVisible();
  // Picking a photo turns the headline into that gathering.
  const cricket = page.getByRole("button", { name: "Gully cricket, all levels" });
  await cricket.click();
  await expect(cricket).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { level: 1, name: "Gully cricket at seven. Three short." })).toBeVisible();
  await expectAccessible(page);
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `no sideways scroll at ${width}px`).toBe(true);
  }
  await mockLiveBackend(page, true);
  await page.goto("/");
  // The first visit to /events compiles it in the dev server.
  await expect(page).toHaveURL(/\/events\/?$/, { timeout: 20000 });
});

test("signed out, the landing page is where people browse, and it keeps their place", async ({ page }) => {
  await mockLiveBackend(page, false, false, { extraEvents: [{ ...event, id: "poem", title: "Poetry night", category: "Creative" }] });
  await page.goto("/events");
  await expect(page).toHaveURL(/\/#gatherings$/);
  await expect(page.getByRole("heading", { name: "Coming up" })).toBeInViewport();
  await expect(page.getByRole("link", { name: /Poetry night/ })).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: "test-results/live-discovery.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.screenshot({ path: "test-results/live-discovery-mobile.png", fullPage: true });
  await page.getByLabel("Search gatherings").fill("music");
  await expect(page.getByRole("heading", { name: "Nothing on. Yet." })).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await page.getByRole("button", { name: "Games", exact: true }).click();
  await expect(page.getByRole("link", { name: /Poetry night/ })).toHaveCount(0);
  await page.getByRole("link", { name: /A small board game evening/ }).click();
  await expect(page.getByRole("heading", { name: event.title })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in to join" })).toBeVisible();
  await expect(page).toHaveTitle(/Mehfil/, { timeout: 15_000 }); // Streams in after the test server gives up on its missing database.
  // Nothing to navigate to without an account: just the logo and a way in.
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Sign in", exact: true })).toHaveAttribute("href", "/signin");
  await expectAccessible(page);
  await page.getByRole("link", { name: "All gatherings" }).click();
  await expect(page.getByRole("heading", { name: "Coming up" })).toBeAttached();
  await expect(page.getByRole("link", { name: /A small board game evening/ })).toBeVisible();
});

test("with nothing on anywhere, the landing page asks for a first host and labels its examples", async ({ page }) => {
  await mockLiveBackend(page, false);
  await page.route(/\/api\/v1\/events\/(\?|$)/, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { items: [], nextCursor: null } }) }));
  await page.goto("/");
  await expect(page.getByText("Someone has to go first.")).toBeVisible();
  await expect(page.getByText("These are examples, to give you ideas.")).toBeVisible();
  await expectAccessible(page);
});

test("a signed-in person whose data fails to load is not bounced between Discover and the landing page", async ({ page }) => {
  await mockLiveBackend(page, true);
  await page.route("**/api/v1/state/", (route) => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ success: false, error: "Database unavailable" }) }));
  let loads = 0;
  page.on("framenavigated", (frame) => { if (frame === page.mainFrame()) loads++; });
  await page.goto("/events");
  await expect(page.getByText("Database unavailable")).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page).toHaveURL(/\/events\/?$/);
  expect(loads).toBeLessThanOrEqual(2);
});

test("Live routes, invite join, sign-in return, and theme choice work", async ({ page }) => {
  await mockLiveBackend(page, false);
  await page.goto(`/r/${event.id}`);
  await expect(page.getByRole("heading", { name: event.title })).toBeVisible();
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(page.locator(".live-shell")).toHaveAttribute("data-theme", "dark");
  await expectAccessible(page);
  await page.goto(`/r/${event.id}?join=1`);
  await expect(page.getByText("You were invited to this gathering.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in to join" })).toBeVisible();
  await page.getByRole("button", { name: "Sign in to join" }).click();
  await expect(page).toHaveURL(new RegExp(`/signin/?\\?next=.*${event.id}`));
  await expect(page.getByRole("link", { name: /You're signing in for A small board game evening/ })).toBeVisible();
  await page.reload(); // Still there when the phone reloads the tab.
  await expect(page.getByRole("link", { name: /You're signing in for A small board game evening/ })).toBeVisible();
  await page.goto("/signin?next=%2Fcreate");
  await expect(page.getByText("Sign in to host a gathering.")).toBeVisible();
  await expect(page.locator(".live-shell")).toHaveAttribute("data-theme", "dark");
});

test("a visitor can report a concern without signing in", async ({ page }) => {
  let body: Record<string, string> | undefined;
  let answer: { status: number; json: object } = { status: 429, json: { success: false, error: "Too many reports from your network. Please try again later." } };
  await page.route("**/api/v1/grievances/", (route) => { body = route.request().postDataJSON(); return route.fulfill(answer); });
  await page.goto("/grievance/?source=https://mehfil.example/r/1");
  await expect(page.getByLabel("What is it about?")).toHaveValue("removal");
  await expect(page.getByLabel("Link to the page (optional)")).toHaveValue("https://mehfil.example/r/1");
  // Every problem is named under its field, and the first one gets the cursor.
  await page.getByLabel("What happened?").fill("Too short.");
  await page.getByLabel("Email for our reply").fill("aman@");
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByText("Add a little more, at least 20 more characters.")).toBeVisible();
  await expect(page.getByText("Add your name.")).toBeVisible();
  await expect(page.getByText(/Check the email address/)).toBeVisible();
  await expect(page.getByLabel("Your name")).toBeFocused();
  await expectAccessible(page);
  expect(body).toBeUndefined();
  await page.getByLabel("Your name").fill("Aman");
  await page.getByLabel("Email for our reply").fill("aman@example.com");
  await page.getByLabel("What happened?").fill("Please remove a post that includes my personal details.");
  // Refused or unreachable: nothing they wrote is lost.
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByText("Too many reports from your network. Please try again later.")).toBeVisible();
  answer = { status: 500, json: { success: false, error: "relation does not exist" } };
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByText(/Your report didn't send\. What you wrote is still here/)).toBeVisible();
  answer = { status: 201, json: { success: true, data: { id: "report-ref-123", received: true } } };
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByRole("heading", { name: "We've got your report" })).toBeFocused();
  await expect(page.getByText("report-ref-123")).toBeVisible();
  expect(body).toMatchObject({ name: "Aman", email: "aman@example.com", kind: "removal", source: "https://mehfil.example/r/1", website: "" });
  await expectAccessible(page);
});

test("policies name themselves and lead to each other, and a wrong address says so", async ({ page }) => {
  await page.goto("/legal/terms/");
  await expect(page).toHaveTitle("Terms of use | Mehfil");
  const policies = page.getByRole("navigation", { name: "Policies" });
  await expect(policies.getByRole("link", { name: "Terms of use" })).toHaveAttribute("aria-current", "page");
  await policies.getByRole("link", { name: "Privacy notice" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Privacy notice" })).toBeVisible();
  for (const path of ["/legal/nothing/", "/no-such-page/"]) {
    expect((await page.goto(path))?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Nobody's here" })).toBeVisible();
    await expect(page.getByRole("link", { name: "See what's on" })).toHaveAttribute("href", "/");
  }
});

for (const [name, path] of [["report form", "/grievance/"], ["terms", "/legal/terms/"], ["photo credits", "/credits/"], ["unsubscribed", "/email/unsubscribe/?done=reminders"], ["broken email link", "/email/unsubscribe/?token=x"], ["page not found", "/no-such-page/"]] as const) test(`${name} fits every screen, light and dark`, async ({ page }) => {
  await page.goto(path);
  await page.locator("h1").waitFor();
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => { document.querySelector(".live-shell")!.setAttribute("data-theme", t); }, theme);
    for (const [width, height] of [[320, 568], [360, 640], [390, 844], [768, 1024], [1280, 800]]) {
      await page.setViewportSize({ width, height });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} at ${width}px`).toBe(true);
      const small = await page.locator(".pg").evaluate((e) => [...e.querySelectorAll(".mf-btn, .mf-input, nav a, .pg-licence")].filter((b) => b.getBoundingClientRect().height < 44).map((b) => b.textContent));
      expect(small, `small targets at ${width}px`).toEqual([]);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/s9-${name.replace(/ /g, "-")}-${theme}-${width}.png` });
    }
    await expectAccessible(page);
  }
});

test("live guest returns from profile setup to the gathering and receives a confirmed place", async ({ page }) => {
  await mockLiveBackend(page, true);
  await page.goto(`/#view=event&event=${event.id}`);
  await page.getByRole("button", { name: "Complete profile" }).click();
  await setUpProfile(page);
  await expect(page.getByRole("heading", { name: event.title })).toBeVisible();
  await page.getByRole("button", { name: "Ask to join" }).click();
  await page.getByRole("button", { name: "Send request" }).click();
  // A confirmed place gets its own moment, once.
  const moment = page.getByRole("dialog", { name: "You're in, Aanya!" });
  await expect(moment).toBeVisible();
  await expect(moment.getByRole("button", { name: "Say hi to the group" })).toBeFocused();
  await expectAccessible(page);
  await moment.getByRole("button", { name: "Close" }).click();
  await expect(page.getByText("You're going.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("You're going.")).toBeVisible();
  await expect(moment).toHaveCount(0);
  const calendar = new URL(await page.getByRole("link", { name: /Google Calendar/ }).getAttribute("href") || "");
  expect(calendar.searchParams.get("dates")).toBe("20990101T123000Z/20990101T143000Z"); // 18:00–20:00 IST
  await page.getByText("Report a safety concern").click();
  await page.getByLabel("What happened?").fill("The venue information needs review.");
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByText("Report sent. Our team reviews every report privately.")).toBeVisible();
  await page.getByRole("link", { name: /My gatherings/ }).click();
  await expect(page.getByText("You're going", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Pass" })).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: "test-results/live-plans.png", fullPage: true });
  await page.getByRole("button", { name: "Room" }).click();
  await page.getByLabel(/^Message /).fill("See everyone there!");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByRole("log").getByText("See everyone there!")).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Entry pass" }).click();
  await expect(page.getByText("MF-123")).toBeVisible();
  await page.getByRole("button", { name: "Open room" }).click();
  await expect(page.getByRole("heading", { name: event.title })).toBeVisible();
  await page.goto(`/events/#view=reviews&event=${event.id}`);
  await expect(page.getByText("You can leave feedback after the gathering day.")).toBeVisible();
});

test("a new host completes their profile, verifies with DigiLocker and lands on Host studio", async ({ page }) => {
  await mockLiveBackend(page, true);
  await page.goto("/host/");
  await expect(page.getByRole("heading", { name: "Host something small" })).toBeVisible();
  await expect(page.locator(".hs-steps [aria-current=step]")).toContainText("Your details");
  await page.getByRole("button", { name: "Complete profile" }).click();
  await setUpProfile(page);
  await expect(page.getByRole("heading", { name: "One check, then you can host" })).toBeVisible();
  await expect(page.locator(".hs-steps [aria-current=step]")).toContainText("Your ID");
  await expect(page.getByText("Your full Aadhaar number or the document itself.")).toBeVisible();
  await expectAccessible(page);
  const verify = page.getByRole("button", { name: "Verify with DigiLocker" });
  await verify.click(); // Consent comes first.
  await expect(page.getByText("Tick the box to agree first.")).toBeVisible();
  await expect(page.getByLabel(/I agree to share my Aadhaar details/)).toBeFocused();
  await page.getByLabel(/I agree to share my Aadhaar details/).check();
  await verify.click();
  await expect(page.getByText("Your ID is verified. You can host now.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "You can host now, Aanya" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Host your first gathering" })).toHaveAttribute("href", /\/create/);
  await expect(page.getByText("Verified with Aadhaar XXXX XXXX 1234")).toBeVisible();
  expect(new URL(page.url()).search).toBe(""); // The result flag is removed from the address bar.
});

test("verification shows a clear message while DigiLocker isn't connected", async ({ page }) => {
  await mockLiveBackend(page, true, false, { verificationAvailable: false });
  await page.route("**/api/v1/users/me/", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { id: "guest-1", phone: "+919000000001", name: "Aanya", email: "a@example.com", dob: "2000-01-01", verified: true, hostVerified: false } }) }));
  await page.goto("/host/");
  await expect(page.getByText("ID checks aren't open yet.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Verify with DigiLocker" })).toHaveCount(0);
});

test("a verified host publishes through the sectioned form, with inline checks and review", async ({ page }) => {
  await mockLiveBackend(page, true, true);
  await page.goto("/host/");
  await page.getByRole("link", { name: "Host your first gathering" }).click();
  await expect(page.getByRole("heading", { name: "What's the plan?" })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("Add a title.")).toBeVisible(); // Inline error, next to the field.
  await expect(page.getByLabel("Title")).toBeFocused();
  await page.getByLabel("Title").fill("Neighbourhood chess evening");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("Choose the closest one.")).toBeVisible();
  await page.getByRole("radio", { name: "Games" }).check();
  await page.getByLabel("Description").fill("Bring a chess board and meet neighbours.");
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "When and where?" })).toBeVisible();
  await page.getByLabel("Date", { exact: true }).fill("2099-01-02");
  await page.getByLabel("Start time").fill("18:00");
  await page.getByLabel("End time").fill("20:00");
  await page.getByLabel("City").fill("Atlantis");
  await page.getByLabel("Neighbourhood").fill("Kothrud");
  await page.getByLabel("Exact address").fill("Community hall, Kothrud");
  // Pin the venue from the device's location (no Maps key in tests, so no map is drawn).
  await page.context().grantPermissions(["geolocation"]);
  await page.context().setGeolocation({ latitude: 18.507399, longitude: 73.807648 });
  await page.getByRole("button", { name: "Use my current location" }).click();
  await expect(page.getByText("Pin set.")).toBeVisible();
  await expect(page.getByRole("link", { name: /Check it in Google Maps/ })).toHaveAttribute("href", "https://www.google.com/maps/search/?api=1&query=18.507399,73.807648");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("We don't know that city.")).toBeVisible();
  await page.getByLabel("City").fill("pune");
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "Who can join?" })).toBeVisible();
  await page.getByRole("checkbox", { name: /Guests may bring one friend/ }).check();
  await page.getByRole("button", { name: "Add a question" }).click();
  await page.getByLabel("Question 1", { exact: true }).fill("Have you played chess before?");
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "How many, and how much?" })).toBeVisible();
  await page.getByLabel(/^Priced/).check();
  await page.getByLabel("Price per guest (₹)").fill("200");
  // Taking payments online needs Razorpay connected; paying at the venue doesn't.
  await page.getByLabel(/Full amount online/).check();
  await expect(page.getByRole("button", { name: "Connect Razorpay" })).toBeVisible();
  await page.getByLabel(/^At the venue/).check();
  await expect(page.getByRole("button", { name: "Connect Razorpay" })).toHaveCount(0);
  await page.getByLabel("House rules").fill("Be kind to new players.");
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "Look it over" })).toBeVisible();
  await expect(page.locator(".cr-review")).toContainText("Kothrud, Pune");
  await expect(page.locator(".cr-review")).toContainText("₹200 a guest, paid at the venue");
  await expectAccessible(page);
  await page.getByRole("button", { name: "Edit the plan" }).click();
  await expect(page.getByLabel("Title")).toHaveValue("Neighbourhood chess evening");
  await page.getByRole("button", { name: "Check it" }).click(); // Completed sections can be revisited from the step list.
  await page.getByRole("button", { name: "Publish gathering" }).click();

  await expect(page.getByRole("heading", { name: "Neighbourhood chess evening" })).toBeVisible();
  expect(sent.created).toMatchObject({ conditions: { friendsWelcome: true }, venuePoint: { latitude: 18.507399, longitude: 73.807648 }, priceInr: 200, questions: ["Have you played chess before?"], city: "Pune" });
  await page.getByRole("button", { name: "Manage guest list" }).click();
  await expect(page.getByText("0 of 7 places taken")).toBeVisible();
});

test("Host studio keeps what's coming up, drafts and the past apart", async ({ page }) => {
  const past = { ...event, id: "past-1", title: "Last month's quiz night", date: "2000-01-01", host: "guest-1" };
  const upcoming = { ...event, id: "mine-1", title: "Sunday sketching", host: "guest-1" };
  await mockLiveBackend(page, true, true, { extraEvents: [past, upcoming], drafts: [{ id: "d1", data: { title: "Half-written walk" }, updatedAt: "2026-12-20T10:00:00Z" }] });
  await page.goto("/host/");
  const group = (name: string) => page.locator(".mg-group").filter({ has: page.getByRole("heading", { level: 2, name, exact: true }) });
  await expect(group("Coming up").getByRole("heading", { level: 3 })).toHaveText(["Sunday sketching"]);
  await expect(group("Coming up")).toContainText("0 of 5 places taken");
  await expect(group("Drafts").getByRole("heading", { level: 3 })).toHaveText(["Half-written walk"]);
  await expect(group("Past").getByRole("heading", { level: 3 })).toHaveText(["Last month's quiz night"]);
  await expect(page.getByRole("heading", { name: "Waiting for you" })).toHaveCount(0);
  await expectAccessible(page);
  await page.getByRole("button", { name: "Delete draft, Half-written walk" }).click();
  await page.getByRole("button", { name: "Delete it" }).click();
  await expect(page.getByText("Draft deleted.")).toBeVisible();
  await expect(group("Drafts")).toHaveCount(0);
  await page.getByRole("button", { name: "Host again, Last month's quiz night" }).click();
  // Everything but the date is copied, so it opens there.
  await expect(page.getByText("Everything is copied from last time.")).toBeVisible();
  await expect(page.getByLabel("Date", { exact: true })).toHaveValue("");
  await page.getByRole("button", { name: "The plan" }).click();
  await expect(page.getByLabel("Title")).toHaveValue("Last month's quiz night");
});

test("guests answer the host's questions and confirm eligibility for a priced gathering", async ({ page }) => {
  const priced = { ...event, id: "priced-1", title: "Students' coding circle", priceInr: 150, includes: "Snacks", meetingPoint: "Library gate", questions: ["What are you building?"], conditions: { studentsOnly: true } };
  await mockLiveBackend(page, true, true, { extraEvents: [priced] });
  await page.goto("/r/priced-1/");
  await expect(page.getByText("₹150 · pay at the venue. Includes Snacks.")).toBeVisible();
  await expect(page.getByText("Library gate")).toBeVisible();
  await expect(page.getByText("Students", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Ask to join" }).click();
  await expect(page.getByText(/a place, paid to the host at the venue/)).toBeVisible();
  await page.getByLabel("What are you building?").fill("A bus-timing app");
  await page.getByLabel(/I confirm I'm a student/).check();
  await page.getByRole("button", { name: "Send request" }).click();
  await expect(page.getByRole("dialog", { name: "You're in, Mira!" })).toBeVisible();
  expect(sent.rsvp).toMatchObject({ answers: ["A bus-timing app"], confirmEligibility: true });
});

test("hosts get visible feedback when copying the invite link and land on the gathering's guests", async ({ page, context }) => {
  const mine = { ...event, id: "mine-1", title: "Sunday sketching", host: "guest-1", description: "A long description. ".repeat(60) };
  const other = { ...event, id: "mine-2", title: "Another gathering", host: "guest-1" };
  await mockLiveBackend(page, true, true, { extraEvents: [other, mine] });
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/r/mine-1/");
  await page.getByRole("button", { name: "Copy invite link" }).click();
  await expect(page.getByRole("button", { name: "Link copied" })).toBeVisible(); // Confirmation is on the button itself.
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/r\/mine-1\?join=1$/);

  // Opened from a link or Discover, the host sees the guest view: Discover stays selected and
  // the host tools are reduced to one note.
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(nav.getByRole("link", { name: "Discover" })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "Host" })).not.toHaveAttribute("aria-current", "page");
  await expect(page.getByText("Your gathering is live.")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Manage guest list" })).toHaveCount(0);
  await page.getByRole("link", { name: "Manage it in Host studio" }).click();
  await expect(page).toHaveURL(/\/host\?event=mine-1$/);
  await expect(page.getByRole("heading", { level: 1, name: "Sunday sketching" })).toBeVisible();
  await expect(page.getByText("Nobody yet. Send the invite to a few friends or a group you're in.")).toBeVisible();

  // Opened from Host studio, the same page keeps Host selected and shows the host tools.
  await page.getByRole("button", { name: "View page" }).click();
  await expect(nav.getByRole("link", { name: "Host" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", { name: "Guest list", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Manage guest list" }).click();
  await expect(page).toHaveURL(/\/host\?event=mine-1$/);
});

test("if the browser blocks the clipboard, the invite link is shown ready to copy", async ({ page }) => {
  await mockLiveBackend(page, true, true, { extraEvents: [{ ...event, id: "mine-1", title: "Sunday sketching", host: "guest-1" }] });
  await page.addInitScript(() => { Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("blocked")) } }); });
  await page.goto("/r/mine-1/");
  await page.getByRole("button", { name: "Copy invite link" }).click();
  await expect(page.getByLabel(/Your browser blocked copying/)).toHaveValue(/\/r\/mine-1\?join=1$/);
});

test("the host can pin and remove messages in the room, and sees who is in it", async ({ page }) => {
  const hosted = { ...event, id: "hosted-1", title: "Sunday sketching", host: "guest-1" };
  const t = (min: number) => new Date(Date.now() - min * 60000).toISOString();
  await mockLiveBackend(page, true, true, {
    extraEvents: [hosted],
    members: [{ id: "guest-1", name: "Mira", role: "host" }, { id: "u2", name: "Kabir Rao", role: "guest", checkedIn: false }, { id: "u3", name: "Asha", role: "guest", checkedIn: true }],
    messages: [
      { id: "m1", eventId: "hosted-1", user: "u2", senderName: "Kabir Rao", text: "Hi all! Should I bring my own sketchbook?", createdAt: t(30), updatedAt: t(30) },
      { id: "m2", eventId: "hosted-1", user: "u2", senderName: "Kabir Rao", text: "Also, is parking available?", createdAt: t(29), updatedAt: t(29) },
      { id: "m3", eventId: "hosted-1", user: "guest-1", senderName: "Mira", text: "Yes, bring one. We meet at the lake gate.", createdAt: t(10), updatedAt: t(10) },
      { id: "m4", eventId: "hosted-1", user: "u3", senderName: "Asha", text: "This message breaks the rules", createdAt: t(5), updatedAt: t(5) },
    ],
  });
  await page.goto("/events/#view=room&event=hosted-1");
  const log = page.getByRole("log");
  await expect(log.getByText("Hi all! Should I bring my own sketchbook?")).toBeVisible();
  await expect(page.getByText("Today")).toBeVisible();
  // Kabir's two messages are grouped: his name appears once.
  await expect(log.getByText("Kabir Rao", { exact: true })).toHaveCount(1);
  await expect(page.locator(".rm-people")).toContainText("Asha");
  await expect(page.locator(".rm-people")).toContainText("Checked in");
  await expectAccessible(page);

  await page.getByLabel("Actions for message from You").click();
  await page.getByRole("button", { name: "Pin to top" }).click();
  await expect(page.getByRole("note", { name: "Pinned message" })).toContainText("We meet at the lake gate.");

  await page.getByLabel("Actions for message from Asha").click();
  await page.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText("Remove Asha's message for everyone?")).toBeVisible();
  await page.getByRole("button", { name: "Yes, remove it" }).click();
  await expect(log.getByText("Removed by the host")).toBeVisible();
  await expect(log.getByText("This message breaks the rules")).toHaveCount(0);

  await page.getByRole("note", { name: "Pinned message" }).getByRole("button", { name: "Unpin" }).click();
  await expect(page.getByRole("note", { name: "Pinned message" })).toHaveCount(0);
});

test("guests can delete only their own messages, and a failed send can be retried", async ({ page }) => {
  await mockLiveBackend(page, true, true, {
    failFirstSend: true,
    messages: [{ id: "m1", eventId: event.id, user: "host-1", senderName: "Mira", text: "Welcome, everyone!", createdAt: new Date().toISOString() }],
  });
  await page.route("**/api/v1/state/", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: {
    events: [event], requests: [{ id: "r1", eventId: event.id, user: "guest-1", note: "Hi", status: "approved", token: "pass-1", checkedIn: false, ticketCode: "MF-1" }], notifications: [] } }) }));
  await page.goto(`/events/#view=room&event=${event.id}`);
  await expect(page.getByRole("log").getByText("Welcome, everyone!")).toBeVisible();
  await expect(page.getByLabel("Actions for message from Mira")).toHaveCount(0); // No actions on other people's messages.

  const composer = page.getByLabel(/^Message /);
  await composer.fill("Line one");
  await composer.press("Shift+Enter");
  await composer.type("line two");
  await expect(composer).toHaveValue("Line one\nline two");
  await composer.press("Enter");
  await expect(page.getByText(/Not sent: You're sending messages very quickly/)).toBeVisible();
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText(/Not sent/)).toHaveCount(0);
  await expect(page.getByRole("log").getByText(/Line one\s+line two/)).toBeVisible();

  await page.getByLabel("Actions for message from You").click();
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Yes, delete it" }).click();
  await expect(page.getByRole("log").getByText("Message deleted")).toBeVisible();
});

test("sign-out clears a previously revealed address even when refreshing fails", async ({ page }) => {
  await mockLiveBackend(page, true);
  let signedOut = false;
  const privateEvent = { ...event, address: "Private home address, Kothrud", venuePoint: { latitude: 18.5074, longitude: 73.8076 } };
  await page.route("**/api/v1/state/", (route) => signedOut
    ? route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ success: false, error: "Database unavailable" }) })
    : route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { events: [privateEvent], requests: [], notifications: [] } }) }));
  await page.route(`**/api/v1/events/${event.id}/`, (route) => signedOut
    ? route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ success: false, error: "Database unavailable" }) })
    : route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: privateEvent }) }));
  await page.route("https://mock.supabase.co/auth/v1/logout**", (route) => {
    signedOut = true;
    return route.fulfill({ status: 204 });
  });
  await page.goto(`/#view=event&event=${event.id}`);
  await expect(page.getByText("Private home address, Kothrud")).toBeVisible();
  await expect(page.getByRole("link", { name: /Get directions/ })).toHaveAttribute("href", "https://www.google.com/maps/dir/?api=1&destination=18.5074,73.8076");
  await page.getByRole("link", { name: "Account" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("link", { name: "Join or sign in" })).toBeVisible();
  await expect(page.getByText("Private home address, Kothrud")).toHaveCount(0);
  await page.goto(`/events/#view=event&event=${event.id}`);
  await expect(page.getByText("The exact address shows here on the day", { exact: false })).toBeVisible();
  await expect(page.getByText("Private home address, Kothrud")).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Get directions/ })).toHaveCount(0);
});

test("the feed is searched on the server and loads more on request", async ({ page }) => {
  const extra = [1, 2].map((n) => ({ ...event, id: `extra-${n}`, title: `Poetry night ${n}`, category: "Creative", description: "Read a poem you love." }));
  await mockLiveBackend(page, false, false, { extraEvents: extra, feedPageSize: 2 });
  const feedRequests: string[] = [];
  page.on("request", (request) => { if (new URL(request.url()).pathname.replace(/\/$/, "") === "/api/v1/events") feedRequests.push(request.url()); });
  await page.goto("/events");
  await expect(page.getByText("2+ upcoming gatherings")).toBeVisible();
  await page.getByRole("button", { name: "Show more gatherings" }).click();
  await expect(page.getByText("3 upcoming gatherings")).toBeVisible();
  await expect(page.getByRole("button", { name: "Show more gatherings" })).toHaveCount(0);
  await page.getByLabel("Search gatherings").fill("poetry");
  await expect(page.getByText("2 upcoming gatherings")).toBeVisible();
  await expect(page.getByRole("link", { name: /A small board game evening/ })).toHaveCount(0);
  expect(feedRequests.some((url) => new URL(url).searchParams.get("q") === "poetry")).toBe(true);
  // Typing is debounced: one search request, not one per letter.
  expect(feedRequests.filter((url) => new URL(url).searchParams.has("q")).length).toBe(1);
  await expectAccessible(page);
});

test("guests see who is hosting and how many places are left, and can choose a city", async ({ page }) => {
  const delhi = { ...event, id: "delhi-1", title: "Delhi poetry circle", city: "Delhi", category: "Creative", spotsLeft: 0,
    hostInfo: { name: "Kabir S.", verified: false, hosted: 0, ratingCount: 0 } };
  await mockLiveBackend(page, false, false, { extraEvents: [delhi] });
  await page.goto("/events");
  const card = page.getByRole("link", { name: /A small board game evening/ });
  await expect(card).toContainText("Hosted by Mira K.");
  await expect(card).toContainText("2 places left");
  expect((await card.locator(".live-verified-mark").boundingBox())!.width).toBeLessThan(24);
  await expect(page.getByRole("link", { name: /Delhi poetry circle/ })).toContainText("Full · join the waitlist");

  await page.getByLabel("City").selectOption("Delhi");
  await expect(page.getByText("1 upcoming gathering")).toBeVisible();
  await expect(card).toHaveCount(0);
  // The choice is remembered on this device.
  await page.reload();
  await expect(page.getByLabel("City")).toHaveValue("Delhi");
  await expect(page.getByRole("link", { name: /Delhi poetry circle/ })).toBeVisible();
  await page.getByLabel("City").selectOption("");

  await page.getByRole("link", { name: /A small board game evening/ }).click();
  await expect(page.getByText("Hosted by Mira K.")).toBeVisible();
  await expect(page.getByText("ID verified with DigiLocker")).toBeVisible();
  await expect(page.getByText("Hosted 4 gatherings · ★ 4.8 (12)")).toBeVisible();
  await expect(page).toHaveTitle(/Mehfil/, { timeout: 15_000 }); // Streams in after the test server gives up on its missing database.
  await expectAccessible(page);
});

test("signing in shows where the code went, waits before resending, and allows changing the number", async ({ page }) => {
  await mockLiveBackend(page, false);
  const auth = await mockSignIn(page);
  await page.clock.install();
  await page.goto("/signin");
  await expect(page.getByRole("heading", { name: "Come on in" })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Text me a code" }).click();
  await expect(page.getByText("Enter your 10-digit mobile number.")).toBeVisible();
  await expect(page.getByLabel("Mobile number")).toBeFocused();
  await page.getByLabel("Mobile number").fill("+91 98765 43210");
  await expect(page.getByLabel("Mobile number")).toHaveValue("9876543210");
  await page.getByRole("button", { name: "Text me a code" }).click();
  await expect(page.getByText("We sent a 6-digit code to +91 98765 43210")).toBeVisible();
  await expect(page.getByLabel("Code from the text message")).toBeFocused();
  await expect(page.getByText(/new code in [01]:\d\d/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Send a new code" })).toHaveCount(0);
  await expectAccessible(page);
  // The phone closed the tab while they were reading the message: same place, same number.
  await page.reload();
  await expect(page.getByText("We sent a 6-digit code to +91 98765 43210")).toBeVisible();
  await page.clock.runFor(61_000);
  await page.getByRole("button", { name: "Send a new code" }).click();
  await expect(page.getByText("New code sent.")).toBeVisible();
  expect(auth.codesSent).toBe(2);
  await page.getByRole("button", { name: "Change number" }).click();
  await expect(page.getByLabel("Mobile number")).toHaveValue("9876543210");
  // The same number again needs no third message.
  await page.getByRole("button", { name: "Text me a code" }).click();
  await expect(page.getByRole("heading", { name: "Check your texts" })).toBeVisible();
  expect(auth.codesSent).toBe(2);
});

test("someone new signs in from a gathering, answers three questions and lands back on it", async ({ page }) => {
  await mockLiveBackend(page, false);
  await mockSignIn(page);
  await page.goto(`/r/${event.id}`);
  await page.getByRole("button", { name: "Sign in to join" }).click();
  await page.getByLabel("Mobile number").fill("9876543210");
  await page.getByRole("button", { name: "Text me a code" }).click();
  const code = page.getByLabel("Code from the text message");
  await code.pressSequentially("999999"); // The sixth digit checks it by itself.
  await expect(page.getByRole("alert").filter({ hasText: "That code isn't right" })).toBeVisible();
  await expect(code).toHaveValue("");
  await expect(code).toBeFocused();
  await expectAccessible(page);
  await code.pressSequentially("123456");
  await expect(page.getByRole("heading", { name: "Nice to meet you" })).toBeFocused();
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeHidden(); // One thing at a time.
  await expectAccessible(page);
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page.getByText("Add your name.")).toBeVisible();
  await expect(page.getByText("Add your email.")).toBeVisible();
  await expect(page.getByText("Add the day, month and year.")).toBeVisible();
  await expect(page.getByLabel("Name", { exact: true })).toBeFocused();
  await expectAccessible(page);
  const save = page.waitForRequest((r) => r.method() === "PATCH");
  await setUpProfile(page);
  expect(JSON.parse((await save).postData() || "{}")).toEqual({ name: "Aanya", email: "aanya@example.com", dob: "2000-01-01" });
  await expect(page.getByRole("heading", { name: event.title })).toBeVisible();
  await expect(page.getByText("You're set, Aanya.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Ask to join" })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("mehfil-signin"))).toBeNull();
});

test("someone returning goes straight in, without their profile flashing past", async ({ page }) => {
  await mockLiveBackend(page, false, true);
  await mockSignIn(page);
  await page.goto("/signin");
  await page.evaluate(() => {
    const seen = ((window as any).seen = [] as string[]);
    new MutationObserver(() => { const h = document.querySelector("main h1")?.textContent || ""; if (seen.at(-1) !== h) seen.push(h); }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  await page.getByLabel("Mobile number").fill("9876543210");
  await page.getByRole("button", { name: "Text me a code" }).click();
  await page.getByLabel("Code from the text message").fill("123456");
  await expect(page).toHaveURL(/\/events\/?$/);
  await expect(page.getByText("Welcome back, Mira.")).toBeVisible();
  await expect(page.getByRole("link", { name: /A small board game evening/ })).toBeVisible();
  expect(await page.evaluate(() => (window as any).seen)).not.toContain("Mira");
});

test("sign-in problems say what to do in plain words", async ({ page }) => {
  await mockLiveBackend(page, false, true);
  const auth = await mockSignIn(page);
  await page.goto("/signin");
  const alert = page.locator(".mf-error");
  await page.getByLabel("Mobile number").fill("9876543210");
  auth.refuse = { status: 400, body: { code: "phone_provider_disabled", message: "Unsupported phone provider" } };
  await page.getByRole("button", { name: "Text me a code" }).click();
  await expect(alert).toHaveText("We can't send codes right now. Try again in a little while.");
  auth.refuse = { status: 429, body: { code: "over_sms_send_rate_limit", message: "For security purposes, you can only request this after 42 seconds." } };
  await page.getByRole("button", { name: "Text me a code" }).click();
  await expect(alert).toHaveText("We sent you a code a moment ago. Use that one, or wait to get another.");
  await expect(page.getByText(/new code in 0:4\d/)).toBeVisible();
  // The code was right but the account didn't load: they are not asked for a new code.
  await page.route("**/api/v1/state/**", (route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ success: false, error: "Down" }) }));
  await page.getByLabel("Code from the text message").fill("123456");
  await expect(page.getByRole("heading", { name: "Almost there" })).toBeVisible();
  await page.unroute("**/api/v1/state/**");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Welcome back, Mira.")).toBeVisible();
});

test("signing in fits every screen, light and dark", async ({ page }) => {
  await mockLiveBackend(page, false);
  await mockSignIn(page);
  const fits = async (name: string) => {
    for (const theme of ["light", "dark"]) {
      await page.evaluate((t) => { document.querySelector(".live-shell")!.setAttribute("data-theme", t); }, theme);
      for (const [width, height] of [[320, 568], [360, 640], [390, 844], [768, 1024], [1280, 800]]) {
        await page.setViewportSize({ width, height });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} at ${width}px`).toBe(true);
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}-${theme}-${width}.png` });
      }
      await expectAccessible(page);
    }
  };
  await page.goto("/signin");
  await expect(page.getByRole("heading", { name: "Come on in" })).toBeVisible();
  await fits("number");
  await page.goto(`/signin?next=/r/${event.id}`);
  await expect(page.getByText("You're signing in for")).toBeVisible();
  await fits("for-event");
  await page.getByLabel("Mobile number").fill("9876543210");
  await page.getByRole("button", { name: "Text me a code" }).click();
  await page.getByLabel("Code from the text message").pressSequentially("482");
  await fits("code");
  await page.getByLabel("Code from the text message").fill("123456");
  await expect(page.getByRole("heading", { name: "Nice to meet you" })).toBeVisible();
  await page.getByRole("button", { name: "Save and continue" }).click();
  await fits("setup");
});

test("the bell shows what happened, marks it read when opened, and leads to the gathering", async ({ page }) => {
  const now = Date.now();
  await mockLiveBackend(page, true, false, { notifications: [
    { id: "n1", kind: "approved", eventId: event.id, read: false, createdAt: new Date(now - 5 * 60_000).toISOString(),
      data: { eventTitle: event.title, eventDate: event.date, eventTime: event.time, area: event.area, city: event.city } },
    { id: "n2", kind: "waitlisted", eventId: event.id, read: true, createdAt: new Date(now - 26 * 3600_000).toISOString(), data: { eventTitle: "Poetry night" } },
  ] });
  sent.markedRead = false;
  await page.goto("/my-gatherings");
  const bell = page.getByRole("button", { name: "Notifications, 1 unread" });
  await expect(bell).toBeVisible();
  await bell.click();
  const panel = page.getByRole("region", { name: "Notifications" });
  await expect(panel).toBeFocused();
  await expect(panel.getByRole("link", { name: /You're in: A small board game evening/ })).toContainText("5 min ago");
  await expect(panel.getByRole("link", { name: /on the waitlist for Poetry night/ })).toContainText("Yesterday");
  await expect(page.getByRole("button", { name: "Notifications", exact: true })).toBeVisible(); // Read straight away.
  await expect.poll(() => sent.markedRead).toBe(true);
  await expectAccessible(page);
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Notifications", exact: true })).toBeFocused();
  await page.getByRole("button", { name: "Notifications", exact: true }).click();
  await panel.getByRole("link", { name: /You're in/ }).click();
  await expect(page).toHaveURL(new RegExp(`/r/${event.id}/?$`));
  await expect(panel).toHaveCount(0);
});

test("the profile asks to confirm the email address and saves which emails to get", async ({ page }) => {
  await mockLiveBackend(page, true, true, { email: { verified: false } });
  sent.verificationRequests = 0;
  sent.emailPrefs = undefined;
  await page.goto("/signin");
  await expect(page.getByText("Confirm your email to get updates.")).toBeVisible();
  // No link has gone out for this address yet, so the page doesn't claim one has.
  await expect(page.getByText("We'll send a link to mira@example.com.")).toBeVisible();
  await page.getByRole("button", { name: "Send the link" }).click();
  await expect(page.getByText("We sent a new link to mira@example.com.")).toBeVisible();
  expect(sent.verificationRequests).toBe(1);
  const reminders = page.getByRole("checkbox", { name: /Reminders/ });
  await expect(reminders).toBeChecked();
  await reminders.uncheck();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  expect(sent.emailPrefs).toEqual({ reminders: false });
  await expect(page.getByRole("checkbox", { name: /Host alerts/ })).toBeVisible(); // Verified hosts only.
  await expectAccessible(page);
});

test("\"Signed out.\" is the same floating message on the landing page", async ({ page }) => {
  await page.clock.install();
  await mockLiveBackend(page, false, false);
  await page.goto("/");
  const note = page.locator(".live-notice");
  await expect(note).toHaveCount(0);
  for (const [width, height] of [[1440, 900], [320, 640], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => sessionStorage.setItem("mehfil-goodbye", "Signed out."));
    await page.reload({ waitUntil: "commit" }); // Not "load": on a busy computer the message could be gone by then.
    await expect(note).toContainText("Signed out.");
    await page.clock.runFor(1000);
    await expect(note).toHaveCSS("position", "fixed");
    await note.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished))); // Once it has slid in.
    const box = (await note.boundingBox())!;
    if (width > 760) { expect(box.width).toBeLessThan(441); expect(box.y).toBeGreaterThan(height - 120); }
    else expect(box.y).toBeGreaterThanOrEqual(68); // Under the header.
    expect(box.x + box.width).toBeLessThanOrEqual(width - 12);
    await expectAccessible(page);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/out-${width}.png` });
    await page.clock.runFor(7000);
    await expect(note).toHaveCount(0);
  }
});

test("short messages float in a corner and leave by themselves", async ({ page }) => {
  await page.clock.install();
  await mockLiveBackend(page, true, true, { email: { verified: true } });
  const note = page.locator(".live-notice");
  await page.setViewportSize({ width: 1830, height: 960 });
  await page.goto("/signin/?email=confirmed");
  await expect(note).toContainText("Your email is confirmed.");
  const before = (await page.locator("main h2").first().boundingBox())!.y;
  await page.clock.runFor(1000);
  const box = (await note.boundingBox())!;
  expect(box.width).toBeLessThan(441); // Not a bar across the page.
  expect(box.y).toBeGreaterThan(800);
  await note.hover(); // It waits while someone is reading it.
  await page.clock.runFor(30_000);
  await expect(note).toBeVisible();
  await page.mouse.move(900, 300);
  await page.clock.runFor(8000);
  await expect(note).toHaveCount(0);
  expect((await page.locator("main h2").first().boundingBox())!.y).toBe(before);

  // Problems stay longer, then leave too; closing works at once. Every size, both themes.
  await page.goto("/signin/?email=link-expired");
  await expect(note).toContainText("That confirmation link has expired");
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => { document.querySelector(".live-shell")!.setAttribute("data-theme", t); }, theme);
    for (const [width, height] of [[1280, 720], [768, 1024], [390, 844], [320, 568]]) {
      await page.setViewportSize({ width, height });
      const b = (await note.boundingBox())!;
      expect(b.x, `left edge at ${width}px`).toBeGreaterThanOrEqual(12);
      expect(b.x + b.width, `right edge at ${width}px`).toBeLessThanOrEqual(width - 12);
      if (width <= 760) expect(b.y + b.height).toBeLessThan(height / 2); // Clear of the menu at the bottom.
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/note-${theme}-${width}.png` });
    }
    await expectAccessible(page);
  }
  await page.clock.runFor(5000);
  await expect(note).toBeVisible();
  await page.clock.runFor(20_000);
  await expect(note).toHaveCount(0);
  await page.goto("/signin/?email=link-expired");
  await page.getByRole("button", { name: "Dismiss message" }).click();
  await page.clock.runFor(300);
  await expect(note).toHaveCount(0);
});

test("arriving from a confirmation link says so and tidies the address bar", async ({ page }) => {
  await mockLiveBackend(page, true, true, { email: { verified: true } });
  await page.goto("/signin/?email=confirmed");
  await expect(page.getByText("Your email is confirmed.")).toBeVisible();
  await expect(page).toHaveURL(/\/signin\/?$/);
  await page.getByRole("heading", { name: "Notifications" }).click();
  await expect(page.getByText("mira@example.com is confirmed.")).toBeVisible();
  await page.goto("/signin/?email=link-expired");
  await expect(page.locator(".live-notice--error")).toContainText("That confirmation link has expired");
});

test("without an email service, the profile makes no email promises", async ({ page }) => {
  await mockLiveBackend(page, true, true);
  await page.goto("/signin");
  await expect(page.getByRole("heading", { name: "Mira", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Notifications" })).toHaveCount(0);
  await expect(page.getByText("Tell me about")).toHaveCount(0);
});

const confirmedPass = { id: "request-1", eventId: event.id, user: "guest-1", note: "Hi", status: "approved", token: "pass-token-1", checkedIn: false, ticketCode: "MF-123" };

test("the entry pass can be saved, shared as a card without the code, and given up in two taps", async ({ page }) => {
  await mockLiveBackend(page, true, true, { requests: [confirmedPass] });
  sent.cancelled = undefined;
  await page.goto(`/events/#view=pass&event=${event.id}`);
  await expect(page.getByRole("heading", { name: event.title })).toBeVisible();
  await expect(page.getByText("MF-123")).toBeVisible();
  await expect(page.getByRole("img", { name: /Entry QR code/ })).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save pass to phone" }).click();
  expect((await download).suggestedFilename()).toBe("a-small-board-game-evening-pass.png");

  await page.getByRole("button", { name: "Share that you're going" }).click();
  const dialog = page.getByRole("dialog", { name: "Share that you're going" });
  await expect(dialog.getByRole("img", { name: /Preview: I'm going to/ })).toBeVisible();
  await expect(dialog).toContainText("It never shows your entry pass or the exact address.");
  await dialog.getByLabel("Post", { exact: true }).check();
  await expect(dialog.getByRole("img", { name: /Preview/ })).toBeVisible();
  await dialog.getByLabel("Show my first name").check();
  await expect(dialog.getByRole("img", { name: /Preview/ })).toBeVisible();
  const card = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download image" }).click();
  expect((await card).suggestedFilename()).toBe("a-small-board-game-evening-post.png");
  await expectAccessible(page);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Share that you're going" })).toBeFocused();

  await page.getByRole("button", { name: "I can't make it" }).click();
  await expect(page.getByText("Give up your place?")).toBeVisible();
  await expect(page.getByRole("button", { name: "Yes, give up my place" })).toBeFocused();
  await page.getByRole("button", { name: "Keep my place" }).click();
  expect(sent.cancelled).toBeUndefined();
  await page.getByRole("button", { name: "I can't make it" }).click();
  await page.getByRole("button", { name: "Yes, give up my place" }).click();
  await expect(page.getByText("Your place has been given up.")).toBeVisible();
  expect(sent.cancelled).toBe(event.id);
});

test("on the day, guests see a Today card and quick messages in the room", async ({ page }) => {
  // The gathering is at 18:00 IST on its day; the browser's clock is set to 15:30 that day.
  await page.clock.install({ time: new Date(`${event.date}T15:30:00+05:30`) });
  const today = { ...event, id: "today-1", address: "12 MG Road, Kothrud", venuePoint: { latitude: 18.5, longitude: 73.8 } };
  await mockLiveBackend(page, true, true, { extraEvents: [today], requests: [{ ...confirmedPass, eventId: "today-1" }] });
  await page.goto("/my-gatherings");
  const card = page.getByRole("region", { name: event.title });
  await expect(card.first()).toContainText("Starts in 2 h 30 min");
  await expect(card.first()).toContainText("12 MG Road, Kothrud");
  await expect(card.first().getByRole("link", { name: /Directions/ })).toHaveAttribute("href", "https://www.google.com/maps/dir/?api=1&destination=18.5,73.8");
  await card.first().getByRole("button", { name: "Room" }).click();
  await page.getByRole("button", { name: "Running late, about 15 min" }).click();
  await expect(page.getByRole("log").getByText("Running late, about 15 min")).toBeVisible();
});

test("the host checks guests in by name, offline too, and the check-ins sync when back online", async ({ page, context }) => {
  await page.clock.install({ time: new Date(`${event.date}T17:45:00+05:30`) });
  const hosted = { ...event, id: "hosted-today", host: "guest-1" };
  await mockLiveBackend(page, true, true, { extraEvents: [hosted], requests: [
    { id: "g1", eventId: hosted.id, user: "u1", status: "approved", guestName: "Aanya Rao", checkedIn: false, token: "", passHashes: [] },
    { id: "g2", eventId: hosted.id, user: "u2", status: "approved", guestName: "Kabir Shah", checkedIn: true, token: "", passHashes: [] },
    { id: "g3", eventId: hosted.id, user: "u3", status: "approved", guestName: "Zoya Ali", checkedIn: false, token: "", passHashes: [] },
  ] });
  sent.checkIns = [];
  await page.goto(`/events/#view=checkin&event=${hosted.id}`);
  await expect(page.getByRole("heading", { name: "1 of 3 here" })).toBeVisible();
  await page.getByRole("button", { name: "Check in Aanya Rao" }).click();
  await expect(page.getByText("Aanya Rao is checked in")).toBeVisible();
  await expect(page.getByRole("heading", { name: "2 of 3 here" })).toBeVisible();
  expect(sent.checkIns).toEqual([{ eventId: hosted.id, requestId: "g1" }]);

  // Offline: requests never reach the server (routed requests would otherwise still be answered).
  let offline = true;
  await page.route("**/api/v1/**", (route) => offline ? route.abort("internetdisconnected") : route.fallback());
  await context.setOffline(true);
  await page.getByRole("button", { name: "Check in Zoya Ali" }).click();
  await expect(page.locator(".dr-result")).toContainText("Zoya Ali is checked inSaved on this phone.");
  await expect(page.locator(".dr-result")).toBeVisible();
  await expect(page.getByRole("heading", { name: "3 of 3 here" })).toBeVisible();
  await expect(page.getByText("Arrived, not synced yet")).toBeVisible();
  await expect(page.getByText("1 check-in is saved on this phone")).toBeVisible();
  await page.getByLabel("Or type their entry code").fill("MF-999");
  await page.getByRole("button", { name: "Check in", exact: true }).click();
  await expect(page.getByText(/There's no signal, and this phone hasn't saved today's passes/)).toBeVisible();
  await expectAccessible(page);

  offline = false;
  await context.setOffline(false);
  await page.clock.runFor(1500); // The app waits a moment after reconnecting before syncing.
  await expect(page.getByText("Synced 1 door check-in made offline.")).toBeVisible();
  expect(sent.checkIns).toEqual([{ eventId: hosted.id, requestId: "g1" }, { eventId: hosted.id, requestId: "g3" }]);
});

test("without a connection, the saved pass still opens and says it is a saved copy", async ({ page }) => {
  await mockLiveBackend(page, true, true, { requests: [confirmedPass] });
  await page.goto("/my-gatherings");
  await expect(page.getByRole("button", { name: "Pass" })).toBeVisible();
  // The connection drops: every API call now fails as a network error.
  await page.route("**/api/v1/**", (route) => route.abort("internetdisconnected"));
  await page.goto(`/events/#view=pass&event=${event.id}`);
  await page.reload();
  const offline = page.getByText(/You're offline. Showing what's saved on this phone, updated/);
  await expect(offline).toBeVisible();
  await expect(offline).toHaveCSS("font-size", "16px");
  if (process.env.SHOTS) for (const theme of ["light", "dark"]) for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 700 });
    await page.evaluate((t) => document.querySelector(".live-shell")!.setAttribute("data-theme", t), theme);
    await page.screenshot({ path: `${process.env.SHOTS}/offline-${theme}-${width}.png` });
  }
  await expect(page.getByText("MF-123")).toBeVisible();
  await expect(page.getByRole("img", { name: /Entry QR code/ })).toBeVisible();
});

test("signing out removes the saved copy from the phone", async ({ page }) => {
  await mockLiveBackend(page, true, true, { requests: [confirmedPass] });
  await page.goto("/my-gatherings");
  await expect(page.getByRole("button", { name: "Pass" })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("mehfil-offline-v1"))).toContain("pass-token-1");
  await page.route("https://mock.supabase.co/auth/v1/logout**", (route) => route.fulfill({ status: 204 }));
  await page.getByRole("link", { name: "Mira" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("link", { name: "Join or sign in" })).toBeVisible();
  await expect(page.getByText("Signed out.")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("mehfil-offline-v1"))).toBeNull();
});

test("with no connection at all, the app and the saved pass still open (production build)", async ({ page, context }) => {
  test.skip(!process.env.TEST_PRODUCTION, "The service worker runs in production builds only");
  await mockLiveBackend(page, true, true, { requests: [confirmedPass] });
  const manifest = await (await page.request.get("/manifest.webmanifest")).json();
  expect(manifest).toMatchObject({ short_name: "Mehfil", display: "standalone", start_url: "/my-gatherings/" });
  await page.goto("/my-gatherings");
  await expect(page.getByRole("button", { name: "Pass" })).toBeVisible();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  // Let the worker keep the files this page loaded, including the pass screen loaded ahead.
  await page.waitForFunction(async () => (await (await caches.open("mehfil-v1-static")).keys()).length > 5);
  await page.waitForTimeout(1000);

  await page.route("**/api/v1/**", (route) => route.abort("internetdisconnected"));
  await context.setOffline(true);
  await page.goto(`/events/#view=pass&event=${event.id}`);
  await expect(page.getByText(/You're offline. Showing what's saved on this phone/)).toBeVisible();
  await expect(page.getByText("MF-123")).toBeVisible();
  await expect(page.getByRole("img", { name: /Entry QR code/ })).toBeVisible();
});

const hostPerson = { name: "Mira K.", host: true, bio: "I run small sketching and board game evenings.", interests: ["Games", "Creative"], hosted: 4, rating: 4.8, ratingCount: 12, followers: 30, attended: 2, upcoming: [event] };

test("a guest opens the host's profile from a gathering, follows them, and can report them privately", async ({ page }) => {
  await mockLiveBackend(page, true, false, { people: { "host-1": hostPerson } });
  sent.personReport = undefined;
  await page.goto(`/r/${event.id}`);
  await page.getByRole("link", { name: "Mira K." }).click();
  await expect(page).toHaveURL(/\/u\/host-1\/?$/);
  await expect(page.getByRole("heading", { name: "Mira K." })).toBeVisible();
  await expect(page.getByText("Host · ID verified with DigiLocker")).toBeVisible();
  await expect(page.getByText("I run small sketching and board game evenings.")).toBeVisible();
  await expect(page.getByRole("list", { name: "Interests" })).toContainText("Creative");
  await expect(page.getByText("30 followers")).toBeVisible();
  await expect(page.getByRole("link", { name: /A small board game evening/ })).toBeVisible();
  await page.getByRole("button", { name: "Follow" }).click();
  await expect(page.getByText("You're following Mira K., and we'll tell you when they host something new.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Following" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("31 followers")).toBeVisible();
  await page.getByText("More", { exact: true }).click();
  await page.getByRole("button", { name: "Report Mira K." }).click();
  await page.getByLabel("What happened?").fill("Asked guests to pay in advance.");
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByText("Report sent.")).toBeVisible();
  expect(sent.personReport).toEqual({ personId: "host-1", reason: "Asked guests to pay in advance." });
  await expectAccessible(page);
});

test("blocking someone hides their messages in a room and is undone from the profile", async ({ page }) => {
  await mockLiveBackend(page, true, true, {
    people: { "guest-9": { name: "Kabir S." } },
    members: [{ id: "host-1", name: "Mira", role: "host" }, { id: "guest-1", name: "Mira", role: "guest" }, { id: "guest-9", name: "Kabir S.", role: "guest" }],
    messages: [{ id: "m1", eventId: event.id, user: "guest-9", senderName: "Kabir S.", text: "Something unkind", createdAt: new Date().toISOString() }],
    requests: [confirmedPass],
  });
  await page.goto(`/events/#view=room&event=${event.id}`);
  await expect(page.getByRole("log").getByText("Something unkind")).toBeVisible();
  await page.getByRole("log").getByRole("link", { name: "Kabir S." }).click();
  await page.getByText("More", { exact: true }).click();
  await page.getByRole("button", { name: "Block Kabir S." }).click();
  await expect(page.getByText("They can't ask to join your gatherings, and you won't see their messages.")).toBeVisible();
  await page.getByRole("button", { name: "Block Kabir", exact: true }).click();
  await expect(page.locator(".live-notice")).toHaveText("You blocked Kabir S. They can't ask to join your gatherings and you won't see their messages. They aren't told.");
  await page.goto(`/events/#view=room&event=${event.id}`);
  await expect(page.getByRole("log").getByText("Hidden: you blocked this person")).toBeVisible();
  await expect(page.getByRole("log").getByText("Something unkind")).toHaveCount(0);
  await page.goto("/signin");
  await expect(page.getByRole("heading", { name: "People you've blocked" })).toBeVisible();
  await page.getByRole("heading", { name: "People you've blocked" }).click();
  await page.getByRole("button", { name: "Unblock Kabir S." }).click();
  await expect(page.getByText("You unblocked Kabir S.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "People you've blocked" })).toHaveCount(0);
});

test("the profile takes a photo, an about line and interests", async ({ page }) => {
  await mockLiveBackend(page, true, true);
  sent.avatarUploads = 0;
  await page.goto("/signin");
  await page.getByLabel("Add a photo").setInputFiles({ name: "me.png", mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") });
  await expect(page.getByText("Profile photo saved.")).toBeVisible();
  expect(sent.avatarUploads).toBe(1);
  await expect(page.getByRole("button", { name: "Remove" })).toBeVisible();
  await page.getByLabel(/About me/).fill("Weekend cyclist, always up for board games.");
  await expect(page.getByText("117 characters left")).toBeVisible();
  for (const name of ["Games", "Outdoors", "Music", "Books", "Film"]) await page.getByRole("checkbox", { name, exact: true }).check();
  await expect(page.getByRole("checkbox", { name: "Tech", exact: true })).toBeDisabled(); // Five at most.
  const save = page.waitForRequest((r) => new URL(r.url()).pathname.replace(/\/$/, "").endsWith("/api/v1/users/me") && r.method() === "PATCH");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  expect(JSON.parse((await save).postData() || "{}")).toMatchObject({ bio: "Weekend cyclist, always up for board games.", interests: ["Games", "Outdoors", "Music", "Books", "Film"] });
  await expectAccessible(page);
});

test("the profile offers to save only what changed, checks it, and can undo", async ({ page }) => {
  await mockLiveBackend(page, true, true, { email: { verified: true } });
  const patches: Array<Record<string, any>> = [];
  page.on("request", (r) => { if (r.method() === "PATCH") patches.push(JSON.parse(r.postData() || "{}")); });
  await page.goto("/signin");
  const save = page.getByRole("button", { name: "Save", exact: true });
  await expect(page.getByLabel("About me")).toBeVisible();
  await expect(save).toHaveCount(0);
  // Changing something offers to save; changing it back stops offering.
  await page.getByRole("checkbox", { name: "Books", exact: true }).check();
  await expect(save).toBeVisible();
  await page.getByRole("checkbox", { name: "Books", exact: true }).uncheck();
  await expect(save).toHaveCount(0);
  await page.getByLabel("About me").fill("Never mind");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByLabel("About me")).toHaveValue("");
  await expect(save).toHaveCount(0);
  // Mistakes are shown at their own field.
  await page.getByLabel("Instagram").fill("https://evil.example/me");
  await page.getByLabel("Email", { exact: true }).fill("nope");
  await page.getByLabel("Year").fill("99");
  await save.click();
  await expect(page.getByText("That doesn't look like an Instagram username or profile link.")).toBeVisible();
  await expect(page.getByText("That doesn't look like an email address.")).toBeVisible();
  await expect(page.getByText("Type the year in full, like 1999.")).toBeVisible();
  await expect(page.getByLabel("Instagram")).toBeFocused();
  await expectAccessible(page);
  expect(patches).toEqual([]);
  await page.getByLabel("Instagram").fill("https://www.instagram.com/mira.k/");
  await page.getByLabel("Email", { exact: true }).fill("new@example.com");
  await page.getByLabel("Year").fill("1999");
  // A failed save keeps everything typed.
  await page.route("**/api/v1/users/me/", (route) => route.request().method() === "PATCH" ? route.abort() : route.fallback());
  await save.click();
  await expect(page.getByRole("alert").filter({ hasText: "We couldn't connect." })).toBeVisible();
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue("new@example.com");
  await page.unroute("**/api/v1/users/me/");
  await save.click();
  await expect(page.getByText("Saved. Confirm your new email with the link we're sending to new@example.com.")).toBeVisible();
  await expect(save).toHaveCount(0);
  await expect(page.getByLabel("Instagram")).toHaveValue("mira.k"); // Only the username is kept.
  expect(patches.at(-1)).toMatchObject({ email: "new@example.com", socials: { instagram: "mira.k" } });
});

test("a photo that can't be opened says so next to the photo", async ({ page }) => {
  await mockLiveBackend(page, true, true);
  await page.goto("/signin");
  await page.getByLabel("Add a photo").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: Buffer.from("not a photo") });
  await expect(page.getByRole("alert").filter({ hasText: "That photo couldn't be opened. Try another one." })).toBeVisible();
  await page.getByLabel("Add a photo").setInputFiles({ name: "me.pdf", mimeType: "application/pdf", buffer: Buffer.from("x") });
  await expect(page.getByRole("alert").filter({ hasText: "Use a JPEG, PNG or WebP photo." })).toBeVisible();
});

test("email links open the notification settings, and signed-in people pass straight through sign-in", async ({ page }) => {
  await mockLiveBackend(page, true, true, { email: { verified: true } });
  await page.goto("/signin/#notifications");
  await expect(page.getByRole("checkbox", { name: /Reminders/ })).toBeInViewport();
  await page.goto(`/signin?next=/r/${event.id}`);
  await expect(page.getByRole("heading", { name: event.title })).toBeVisible();
  await page.goBack(); // Back doesn't send them forward again.
  await expect(page.getByRole("heading", { name: "Mira", level: 1 })).toBeVisible();
});

test("the profile fits every screen, light and dark", async ({ page }) => {
  test.setTimeout(60_000);
  await mockLiveBackend(page, true, true, { email: { verified: false }, blocked: [{ id: "guest-9", name: "Kabir S." }], profileName: "Venkatanarasimharajuvaripeta Krishnamoorthy" });
  await page.goto("/signin");
  await expect(page.getByLabel("About me")).toBeVisible();
  for (const name of ["Games", "Music", "Books"]) await page.getByRole("checkbox", { name, exact: true }).check();
  for (const name of ["People you've blocked", "Your data", "Delete account"]) await page.getByRole("heading", { name }).click(); // Notifications opens by itself until the email is confirmed.
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => { document.querySelector(".live-shell")!.setAttribute("data-theme", t); }, theme);
    for (const [width, height] of [[320, 568], [360, 640], [390, 844], [768, 1024], [1280, 800]]) {
      await page.setViewportSize({ width, height });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `profile at ${width}px`).toBe(true);
      if (process.env.SHOTS) for (const part of ["top", "end"]) {
        await page.evaluate((p) => window.scrollTo(0, p === "top" ? 0 : document.body.scrollHeight), part);
        await page.screenshot({ path: `${process.env.SHOTS}/${part}-${theme}-${width}.png` });
        if (width === 390) await page.screenshot({ path: `${process.env.SHOTS}/full-${theme}-${width}.png`, fullPage: true });
      }
    }
    await expectAccessible(page);
  }
});

test("hosts see who is asking to join, and can block them from the request", async ({ page }) => {
  const mine = { ...event, id: "mine-1", title: "Sunday sketching", host: "guest-1", questions: [] };
  await mockLiveBackend(page, true, true, { extraEvents: [mine], people: { "u7": { name: "Zoya A." } }, requests: [
    { id: "q1", eventId: "mine-1", user: "u7", status: "pending", note: "I'd love to join!", guestName: "Zoya Ali", guestBio: "Architect who sketches on weekends.", guestAttended: 3, checkedIn: false, token: "" },
  ] });
  await page.goto("/host?event=mine-1");
  const card = page.locator(".hm-asking > li", { hasText: "Zoya Ali" });
  await expect(card).toContainText("Been to 3 gatherings");
  await expect(card).toContainText("Architect who sketches on weekends.");
  await expect(card.getByRole("link", { name: "Zoya Ali" })).toHaveAttribute("href", "/u/u7");
  await card.getByRole("button", { name: "Block Zoya Ali" }).click();
  await card.getByRole("button", { name: "Block", exact: true }).click();
  await expect(page.getByText("Zoya is blocked. They aren't told.")).toBeVisible();
});

test("a guest brings a friend: the link goes to the friend, and an unaccepted +1 can be removed", async ({ page, context }) => {
  const friendly = { ...event, conditions: { friendsWelcome: true }, joinMode: "open" };
  await mockLiveBackend(page, true, true, { extraEvents: [], requests: [] });
  await page.route(`**/api/v1/events/${event.id}/`, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: friendly }) }));
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  sent.droppedFriend = false;
  await page.goto(`/r/${event.id}`);
  await page.getByRole("button", { name: "Count me in" }).click();
  await page.getByRole("checkbox", { name: /Bring a friend \(\+1\)/ }).check();
  await page.getByRole("button", { name: "Confirm my place" }).click();
  await expect(page.getByText("Next, send your +1 their invite link.")).toBeVisible();
  await page.keyboard.press("Escape");
  expect(sent.rsvp).toMatchObject({ bringFriend: true });
  await expect(page.getByRole("heading", { name: "Your +1" })).toBeVisible();
  await page.getByRole("button", { name: "Send invite link" }).click();
  await expect(page.getByText("Invite link copied. Send it to your friend.")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(new RegExp(`/r/${event.id}\\?friend=${FRIEND_TOKEN}$`));
  await page.getByRole("button", { name: "Remove my +1" }).click();
  expect(sent.droppedFriend).toBe(false);
  await page.getByRole("button", { name: "Yes, remove them" }).click();
  await expect(page.getByText("Your +1 was removed. You're still going.")).toBeVisible();
  expect(sent.droppedFriend).toBe(true);
  await expect(page.getByRole("heading", { name: "Your +1" })).toHaveCount(0);
});

test("the friend opens the +1 link, sees who invited them, and accepts with their own account", async ({ page }) => {
  await mockLiveBackend(page, true, true);
  sent.claimed = false;
  await page.goto(`/r/${event.id}?friend=${FRIEND_TOKEN}`);
  await expect(page.getByRole("heading", { name: "Aanya invited you as their +1" })).toBeVisible();
  await expect(page.getByText("Aanya is confirmed, so you're in as soon as you accept.")).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Accept invite" }).click();
  await expect(page.getByText("You're Aanya's +1.").first()).toBeVisible();
  expect(sent.claimed).toBe(true);
  await expect(page.getByText(/You're Aanya's \+1\. Your place goes with theirs/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Entry pass" })).toBeVisible();
  // The invite is not offered again once accepted.
  await expect(page.getByRole("heading", { name: "Aanya invited you as their +1" })).toHaveCount(0);
});

test("a restricted +1 invite requires confirming eligibility before accepting", async ({ page }) => {
  const restricted = { ...event, conditions: { friendsWelcome: true, womenOnly: true } };
  await mockLiveBackend(page, true, true);
  await page.route(`**/api/v1/events/${event.id}/`, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: restricted }) }));
  sent.claimed = false;
  sent.claimBody = undefined;
  await page.goto(`/r/${event.id}?friend=${FRIEND_TOKEN}`);
  const accept = page.getByRole("button", { name: "Accept invite" });
  await expect(accept).toBeDisabled();
  await page.getByRole("checkbox", { name: /I confirm I'm a woman/ }).check();
  await expect(accept).toBeEnabled();
  await accept.click();
  await expect(page.getByText("You're Aanya's +1.").first()).toBeVisible();
  expect(sent.claimed).toBe(true);
  expect(sent.claimBody).toEqual({ confirmEligibility: true });
});

test("a used or wrong +1 link says so plainly", async ({ page }) => {
  await mockLiveBackend(page, true, true);
  await page.goto(`/r/${event.id}?friend=${"f".repeat(40)}`);
  await expect(page.getByText("This +1 invite can't be used.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Ask to join" })).toBeVisible();
});

test("hosts see parties on requests, and decide once for a guest and their friend", async ({ page }) => {
  const mine = { ...event, id: "mine-1", title: "Supper club", host: "guest-1", questions: [], conditions: { friendsWelcome: true } };
  await mockLiveBackend(page, true, true, { extraEvents: [mine], requests: [
    { id: "p1", eventId: "mine-1", user: "u1", status: "pending", note: "Can I bring Riya?", guestName: "Aanya Rao", seats: 2, checkedIn: false, token: "" },
    { id: "p2", eventId: "mine-1", user: "u2", status: "pending", note: "Coming as a friend", guestName: "Riya Sen", seats: 0, companionOf: "p1", checkedIn: false, token: "" },
    { id: "p3", eventId: "mine-1", user: "u3", status: "pending", note: "Hi", guestName: "Dev Iyer", seats: 2, checkedIn: false, token: "" },
  ] });
  await page.goto("/host?event=mine-1");
  await expect(page.locator(".hm-asking > li")).toHaveCount(2); // Riya comes with Aanya, so there is one answer for both.
  await expect(page.locator(".hm-asking > li", { hasText: "Aanya Rao" })).toContainText("bringing Riya Sen");
  await expect(page.locator(".hm-asking > li", { hasText: "Dev Iyer" })).toContainText("bringing a +1");
  await expect(page.getByRole("button", { name: "Say yes to Riya Sen" })).toHaveCount(0);
});

test("a host edits a gathering people have joined: limits are explained, and guests are told about a new time and place", async ({ page }) => {
  const mine = { ...event, id: "mine-1", title: "Sunday sketching", host: "guest-1", address: "12 MG Road", capacity: 6, questions: [], conditions: { minAge: 0 } };
  await mockLiveBackend(page, true, true, { extraEvents: [mine], requests: [
    { id: "g1", eventId: "mine-1", user: "u1", status: "approved", guestName: "Aanya Rao", seats: 1, checkedIn: false, token: "" },
    { id: "g2", eventId: "mine-1", user: "u2", status: "approved", guestName: "Kabir Shah", seats: 1, checkedIn: false, token: "" },
  ] });
  sent.edited = undefined;
  await page.goto("/host?event=mine-1");
  await page.getByRole("button", { name: "Edit" }).click();
  await expect(page.getByText("Editing, step 1 of 5")).toBeVisible();
  await expect(page.getByText(/2 people have asked to join, so some things have to stay as they are/)).toBeVisible();
  await expect(page.getByLabel("Title")).toHaveValue("Sunday sketching");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByLabel("Date", { exact: true })).toHaveValue(event.date);
  await page.getByLabel("Start time").fill("19:00");
  await page.getByLabel("End time").fill("21:00");
  await page.getByLabel("Neighbourhood").fill("Baner");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("radio", { name: "18 and over" })).toBeDisabled();
  await page.getByRole("button", { name: "Continue" }).click();
  // Places can't go below those taken (2 guests + the host).
  await page.getByLabel("Group size").fill("2");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("2 places are already taken, so the group can't be smaller than 3 including you.")).toBeVisible();
  await page.getByLabel("Group size").fill("6");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText(/everyone who has asked to join is told about the new date and time and place/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Save draft" })).toHaveCount(0);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Changes saved. 2 guests were told about the new date and time and place.")).toBeVisible();
  expect(sent.edited).toMatchObject({ time: "19:00", end: "21:00", area: "Baner", capacity: 6 });
  await expect(page).toHaveURL(/\/r\/mine-1\/?$/);
});

test("anyone can download their data and delete their account after reading what happens", async ({ page }) => {
  const hosted = { ...event, id: "mine-1", title: "Sunday sketching", host: "guest-1" };
  await mockLiveBackend(page, true, true, { extraEvents: [hosted], requests: [confirmedPass] });
  sent.deleted = undefined;
  await page.route("https://mock.supabase.co/auth/v1/logout**", (route) => route.fulfill({ status: 204 }));
  await page.goto("/signin");
  await page.getByRole("heading", { name: "Your data" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download my data" }).click();
  expect((await download).suggestedFilename()).toBe("mehfil-data-2026-12-26.json");
  await page.getByRole("heading", { name: "Delete account" }).click();
  await expect(page.getByText(/Your upcoming gathering \(Sunday sketching\) will be cancelled, and guests will be told/)).toBeVisible();
  await expect(page.getByText(/Your place or request will be given up/)).toBeVisible();
  await expect(page.getByText(/one-way code from your DigiLocker check, for 180 days/)).toBeVisible();
  const remove = page.getByRole("button", { name: "Delete my account" });
  await expect(remove).toBeDisabled();
  await page.getByLabel("Type DELETE to confirm").fill("delete");
  await expect(remove).toBeDisabled();
  await page.getByLabel("Type DELETE to confirm").fill("DELETE");
  await expectAccessible(page);
  await remove.click();
  await expect(page.getByText("Your account has been deleted.")).toBeVisible();
  expect(sent.deleted).toEqual({ confirm: "DELETE" });
  await expect(page.getByRole("link", { name: "Join or sign in" })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("mehfil-offline-v1"))).toBeNull();
});

test("rooms say when their messages are deleted, and a cleared room takes no new ones", async ({ page }) => {
  await mockLiveBackend(page, true, true, { requests: [confirmedPass] });
  await page.goto(`/events/#view=room&event=${event.id}`);
  // The gathering is on Thu, 1 Jan 2099; messages go 3 days later.
  await expect(page.getByText("They're deleted 3 days after the gathering, on Sun, 4 Jan, so swap contact details if you'd like to stay in touch.")).toBeVisible();
  await expect(page.getByLabel(/^Message /)).toBeVisible();

  const cleared = { ...event, id: "cleared-1", messagesDeletedAt: "2099-01-04T15:30:00.000Z" };
  await page.route(`**/api/v1/events/cleared-1/`, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: cleared }) }));
  await mockLiveBackend(page, true, true, { extraEvents: [cleared], requests: [{ ...confirmedPass, eventId: "cleared-1" }] });
  await page.goto("about:blank"); // A fresh load, so the app reads the new data (a hash change alone wouldn't).
  await page.goto(`/events/#view=room&event=cleared-1`);
  await expect(page.getByText("Messages from this gathering were deleted on Sun, 4 Jan. Rooms keep their messages for 3 days after a gathering.")).toBeVisible();
  await expect(page.getByLabel(/^Message /)).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Quick messages" })).toHaveCount(0);
  await expectAccessible(page);
});

test("the app calls the API at its canonical addresses, so no request is redirected first", async ({ page }) => {
  const paths: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith("/api/v1/")) paths.push(url.pathname);
  });
  await mockLiveBackend(page, true, true, { requests: [confirmedPass] });
  await page.goto("/events");
  await expect(page.getByRole("link", { name: /A small board game evening/ })).toBeVisible();
  await page.goto("/my-gatherings");
  await expect(page.getByRole("button", { name: "Pass" })).toBeVisible();
  await page.goto(`/events/#view=room&event=${event.id}`);
  await expect(page.getByLabel(/^Message /)).toBeVisible();
  expect(paths.length).toBeGreaterThan(4);
  expect(paths.filter((p) => !p.endsWith("/"))).toEqual([]);
});

test("a confirmed guest pays online through Razorpay, with the fee shown before paying", async ({ page }) => {
  const priced = { ...event, id: "priced-2", title: "Pottery evening", priceInr: 400, joinMode: "open", paymentMode: "online" };
  const payment = { status: "due", amount: 800, online: 800, feePaise: 1888, dueAt: "2098-12-31T12:30:00Z" };
  await mockLiveBackend(page, true, true, { extraEvents: [priced], requests: [{ id: "req-7ab", eventId: "priced-2", user: "guest-1", note: "Hi", status: "approved", token: "pass-7", ticketCode: "MF-7", checkedIn: false, seats: 2, payment }] });
  await page.route("https://rzp.test/**", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<title>Razorpay test</title><p>Razorpay test page</p>" }));
  await page.goto("/r/priced-2/");
  const card = page.locator(".gp");
  await expect(card.getByRole("heading", { name: "Pay ₹818.88 to confirm your place" })).toBeVisible();
  await expect(card).toContainText("Wed, 31 Dec, 6 pm");
  await expect(card.locator(".gp-lines")).toContainText("Your place, to Mira₹800");
  await expect(card.locator(".gp-lines")).toContainText("Payment fee (about)₹18.88");
  await expect(card).toContainText("Mehfil never holds it");
  await expectAccessible(page);
  await card.getByRole("button", { name: "Pay ₹818.88" }).click();
  await page.waitForURL("https://rzp.test/pay/priced-2");
  expect(sent.checkout).toBe("priced-2");
});

test("a deposit shows what's paid now and what's left for the venue, and paid places say so", async ({ page }) => {
  const dep = { ...event, id: "priced-3", title: "Supper club", priceInr: 600, paymentMode: "deposit" };
  const paid = { ...event, id: "priced-4", title: "Pottery evening", priceInr: 400, paymentMode: "online" };
  await mockLiveBackend(page, true, true, { extraEvents: [dep, paid], requests: [
    { id: "req-d", eventId: "priced-3", user: "guest-1", note: "Hi", status: "approved", token: "pass-d", checkedIn: false, seats: 1, payment: { status: "due", amount: 600, online: 300, deposit: true, feePaise: 708, chargePaise: 30708 } },
    { id: "req-p", eventId: "priced-4", user: "guest-1", note: "Hi", status: "approved", token: "pass-p", checkedIn: false, seats: 1, payment: { status: "received", amount: 400, online: 400, method: "online" } },
  ] });
  await page.goto("/r/priced-3/");
  const card = page.locator(".gp");
  await expect(card.getByRole("heading", { name: "Pay ₹307.08 now to confirm your place" })).toBeVisible();
  await expect(card.locator(".gp-lines")).toContainText("Half of ₹600, to Mira₹300");
  await expect(card.locator(".gp-lines")).toContainText("At the venue₹300");
  await expect(card.locator(".gp-lines")).not.toContainText("(about)");
  // The pass and My gatherings remind them too.
  await page.goto("/events/#view=pass&event=priced-3");
  await expect(page.locator(".gp-nudge")).toContainText("Pay ₹307.08 online");
  await page.goto("/r/priced-4/");
  await expect(page.locator(".gp")).toContainText("Paid ₹400 online. Verified by Razorpay.");
  await page.goto("/my-gatherings/");
  await expect(page.getByText("Paid ₹400 online")).toBeVisible();
});

test("refunds are explained to the guest at each step", async ({ page }) => {
  test.setTimeout(60_000); // Four gathering pages in one test.
  const g = (id: string, title: string) => ({ ...event, id, title, priceInr: 400, paymentMode: "online" });
  await mockLiveBackend(page, true, true, { extraEvents: [g("rf-1", "Walk one"), g("rf-2", "Walk two"), g("rf-3", "Walk three"), g("rf-4", "Walk four")], requests: [
    { id: "q1", eventId: "rf-1", user: "guest-1", note: "Hi", status: "cancelled", token: "", checkedIn: false, payment: { status: "refund_pending", amount: 400, online: 400, method: "online", refundPaise: 40000 } },
    { id: "q2", eventId: "rf-2", user: "guest-1", note: "Hi", status: "cancelled", token: "", checkedIn: false, payment: { status: "refunded", amount: 400, online: 400, method: "online", refundPaise: 40944 } },
    { id: "q3", eventId: "rf-3", user: "guest-1", note: "Hi", status: "cancelled", token: "", checkedIn: false, payment: { status: "refund_failed", amount: 400, online: 400, method: "online", refundPaise: 40000 } },
    { id: "q4", eventId: "rf-4", user: "guest-1", note: "Hi", status: "cancelled", token: "", checkedIn: false, payment: { status: "expired", amount: 400, online: 400 } },
  ] });
  await page.goto("/r/rf-1/");
  await expect(page.locator(".gp")).toContainText("Your refund of ₹400 is on its way.");
  await page.goto("/r/rf-2/");
  await expect(page.locator(".gp")).toContainText("Refunded ₹409.44.");
  await page.goto("/r/rf-3/");
  await expect(page.locator(".gp")).toContainText("couldn't be sent automatically");
  await page.goto("/r/rf-4/");
  await expect(page.locator(".gp")).toContainText("you get the place back if it's still free, or a full refund automatically");
});

test("hosts see verified payments and refunds, and connect Razorpay from Host studio", async ({ page }) => {
  const mine = { ...event, id: "mine-pay", title: "Supper club", host: "guest-1", priceInr: 300, paymentMode: "online" };
  await mockLiveBackend(page, true, true, { extraEvents: [mine], requests: [
    { id: "r-paid", eventId: "mine-pay", user: "u-a", guestName: "Aanya Rao", status: "approved", token: "", checkedIn: false, seats: 1, payment: { status: "received", amount: 300, online: 300, method: "online" } },
    { id: "r-due", eventId: "mine-pay", user: "u-b", guestName: "Kabir Shah", status: "approved", token: "", checkedIn: false, seats: 1, payment: { status: "due", amount: 300, online: 300, dueAt: "2098-12-31T12:30:00Z" } },
    { id: "r-fail", eventId: "mine-pay", user: "u-c", guestName: "Zoya Ali", status: "cancelled", token: "", checkedIn: false, seats: 1, payment: { status: "refund_failed", amount: 300, online: 300, method: "online", refundPaise: 30708 } },
    { id: "r-pend", eventId: "mine-pay", user: "u-d", guestName: "Dev Iyer", status: "cancelled", token: "", checkedIn: false, seats: 1, payment: { status: "refund_pending", amount: 300, online: 300, method: "online", refundPaise: 30000 } },
  ] });
  await page.route("https://auth.razorpay.test/**", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<title>Razorpay</title><p>Connect</p>" }));
  await page.goto("/host/?event=mine-pay");
  await expect(page.getByText("Paid ₹300 online", { exact: true })).toBeVisible();
  await expect(page.getByText("Hasn't paid ₹300 online yet. Due by Wed, 31 Dec, 6 pm")).toBeVisible();
  const refunds = page.getByRole("region", { name: "Refunds" });
  await expect(refunds).toContainText("₹300 is going back to them through Razorpay");
  await expect(refunds).toContainText("You owe them ₹307.08. Razorpay couldn't send it");
  await expectAccessible(page);
  await refunds.getByRole("button", { name: "Mark refunded: Zoya" }).click();
  await refunds.getByRole("button", { name: "Yes, I've sent it" }).click();
  await expect(page.getByText("Marked Zoya's refund as sent.")).toBeVisible();
  expect(sent.settled).toEqual({ requestId: "r-fail", action: "refunded" });
  await page.getByRole("button", { name: "Mark Kabir paid" }).click();
  await page.getByRole("button", { name: "Yes, they paid" }).click();
  await expect(page.getByText("Marked Kabir as paid.")).toBeVisible();
  expect(sent.settled).toEqual({ requestId: "r-due", action: "received" });
  await page.getByRole("link", { name: "Host studio" }).click();
  // Connecting Razorpay sends the host to Razorpay's consent page.
  // Already open, because the supper club counts on it.
  await page.getByRole("button", { name: "Connect Razorpay" }).click();
  await page.waitForURL(/auth\.razorpay\.test/);
  expect(sent.connectRequests).toBe(1);
});

test("back from Razorpay, Host studio says the account is connected", async ({ page }) => {
  await mockLiveBackend(page, true, true, { gateway: { connected: true } });
  await page.goto("/host/?payments=connected");
  await expect(page.getByText("Razorpay connected. You can now take payments online for priced gatherings.")).toBeVisible();
  await expect(page.locator(".gw")).toContainText("Razorpay connected");
  await expect(page.locator(".gw")).toContainText("Test mode");
  await page.goto("/host/?payments=in_use");
  await expect(page.getByText("That Razorpay account is already connected to another Mehfil host.")).toBeVisible();
});

test("at the door, checking in a guest who hasn't paid asks the host first", async ({ page }) => {
  await page.clock.install({ time: new Date(`${event.date}T17:45:00+05:30`) });
  const hosted = { ...event, id: "hosted-paid", host: "guest-1", priceInr: 300 };
  await mockLiveBackend(page, true, true, { extraEvents: [hosted], requests: [
    { id: "p1", eventId: hosted.id, user: "u1", status: "approved", guestName: "Aanya Rao", checkedIn: false, token: "", passHashes: [], payment: { status: "due", amount: 300, online: 300 } },
    { id: "p2", eventId: hosted.id, user: "u2", status: "approved", guestName: "Kabir Shah", checkedIn: false, token: "", passHashes: [], payment: { status: "received", amount: 300, online: 300, method: "online" } },
  ] });
  sent.checkIns = [];
  await page.goto(`/events/#view=checkin&event=${hosted.id}`);
  // Saying no leaves them waiting.
  await page.getByRole("button", { name: "Check in Aanya Rao" }).click();
  await expect(page.getByText("Aanya hasn't paid the ₹300 due online.")).toBeVisible();
  await page.getByRole("button", { name: "Not yet" }).click();
  await expect(page.getByRole("button", { name: "Check in Aanya Rao" })).toBeVisible();
  expect(sent.checkIns).toEqual([]);
  // Saying yes checks them in; a paid guest goes straight through.
  await page.getByRole("button", { name: "Check in Aanya Rao" }).click();
  await page.getByRole("button", { name: "Check in anyway" }).click();
  await expect(page.getByText("Aanya Rao is checked in")).toBeVisible();
  await page.getByRole("button", { name: "Check in Kabir Shah" }).click();
  await expect(page.getByText("Kabir Shah is checked in")).toBeVisible();
  expect(sent.checkIns).toEqual([{ eventId: hosted.id, requestId: "p1" }, { eventId: hosted.id, requestId: "p2" }]);
});

test("on phones the navigation is a bar at the bottom that steps aside while typing", async ({ page }) => {
  await mockLiveBackend(page, true, true);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/events");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(page.getByText("Hey Mira")).toBeVisible();
  const box = (await nav.boundingBox())!;
  expect(box.y).toBeGreaterThan(600);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  for (const link of await nav.getByRole("link").all()) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  // A gathering is in view without scrolling.
  expect((await page.getByRole("heading", { name: event.title }).boundingBox())!.y).toBeLessThan(740);
  await page.getByLabel("Search gatherings").focus();
  await expect(nav).toBeHidden();
  await page.getByLabel("Search gatherings").blur();
  await nav.getByRole("link", { name: "My gatherings" }).click();
  await expect(page).toHaveURL(/my-gatherings/);
  await expect(nav.getByRole("link", { name: "My gatherings" })).toHaveAttribute("aria-current", "page");
  await expectAccessible(page);
});

test("on phones a gathering keeps its price and action in reach, and joining explains a problem where it happens", async ({ page }) => {
  await mockLiveBackend(page, true, true, { extraEvents: [{ ...event, id: "small", title: "Terrace antakshari and a long evening of old songs", joinMode: "open", photo: "/images/landing/sketch.webp" }] });
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/r/small/");
  const join = page.getByRole("button", { name: "Count me in" });
  await expect(join).toBeInViewport({ ratio: 1 });
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(join).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeHidden(); // The action takes its place.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await expectAccessible(page);
  await page.route("**/api/v1/events/small/rsvp/", (route) => route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ success: false, error: "This gathering just filled up." }) }));
  await join.click();
  const sheet = page.getByRole("dialog", { name: "Count me in" });
  await sheet.getByRole("button", { name: "Confirm my place" }).click();
  await expect(sheet.getByRole("alert")).toHaveText("This gathering just filled up.");
  await expectAccessible(page);
});

test("the You're in moment waits for the host's yes and for payment", async ({ page }) => {
  test.setTimeout(60_000); // Three gathering pages in one test.
  const g = (id: string, title: string) => ({ ...event, id, title, priceInr: 400, paymentMode: "online" });
  const r = (id: string, eventId: string, more: object) => ({ id, eventId, user: "guest-1", note: "Hi", status: "approved", token: id, checkedIn: false, ...more });
  await mockLiveBackend(page, true, true, { extraEvents: [g("ask", "Walk one"), g("owe", "Walk two"), g("paid", "Walk three")], requests: [
    r("a", "ask", { status: "pending" }), r("b", "owe", { payment: { status: "due", amount: 400, online: 400 } }), r("c", "paid", { payment: { status: "received", amount: 400, online: 400, method: "online" } })] });
  await page.goto("/r/ask/");
  await expect(page.getByText("Waiting for Mira to say yes.")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goto("/r/owe/");
  await expect(page.locator(".gp")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goto("/r/paid/");
  await expect(page.getByRole("dialog", { name: "You're in, Mira!" })).toBeVisible();
});

test("on a small phone the whole QR and entry code are in view as soon as the ticket opens", async ({ page }) => {
  await mockLiveBackend(page, true, true, { requests: [confirmedPass] });
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(`/events/#view=pass&event=${event.id}`);
  await expect(page.getByRole("img", { name: /Entry QR code/ })).toBeInViewport({ ratio: 1 });
  await expect(page.getByText("MF-123")).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeHidden();
  await expectAccessible(page);
});

const NOW = `${event.date}T15:30:00+05:30`;
const booked = (id: string, date: string, title: string, more: object = {}) => ({ ...event, id, date, title, ...more });
const asked = (eventId: string, status: string, more: object = {}) => ({ id: `r-${eventId}`, eventId, user: "guest-1", note: "Hi", status, token: "t", checkedIn: false, ...more });
/** One of everything a guest can have in My gatherings, seen on 1 January 2099 at 15:30. */
const everyPlan: MockOptions = {
  extraEvents: [
    booked("now", "2099-01-01", "Terrace carrom", { address: "Flat 4, Sahyadri Apartments, 12 Paud Road, Kothrud", photo: "/images/landing/carrom.webp", venuePoint: { latitude: 18.5, longitude: 73.8 } }),
    booked("owe", "2099-01-04", "Supper club: a long table of Konkani food", { priceInr: 400, paymentMode: "online", photo: "/images/landing/tiffin.webp" }),
    booked("duo", "2099-01-06", "Sunday sketching", { photo: "/images/landing/sketch.webp" }),
    booked("link", "2099-01-09", "Clay for beginners", { photo: "/images/landing/clay.webp" }),
    booked("off", "2099-01-10", "Monsoon playlist swap", { status: "cancelled", category: "Music" }),
    booked("wait", "2099-01-11", "Venkatanarasimharajuvaripeta heritage walk", { hostInfo: { ...event.hostInfo, name: "Kabir S." } }),
    booked("queue", "2099-01-12", "Tabla circle", { photo: "/images/landing/tabla.webp" }),
    booked("refund", "2099-01-13", "Pottery evening", { priceInr: 400 }),
    booked("been", "2098-12-20", "Book swap", { photo: "/images/landing/books.webp" }),
    booked("closed-room", "2098-12-01", "Chai and chess", { messagesDeletedAt: "2098-12-04T00:00:00Z" }),
    ...["a", "b", "c"].map((n) => booked(`old-${n}`, `2098-10-0${n === "a" ? 1 : n === "b" ? 2 : 3}`, `Old gathering ${n}`)),
  ],
  requests: [
    asked("now", "approved"),
    asked("owe", "approved", { payment: { status: "due", amount: 400, online: 400, feePaise: 944, dueAt: "2099-01-02T12:30:00Z" } }),
    asked("duo", "approved", { seats: 2, partnerName: "Kabir" }),
    asked("link", "approved", { seats: 2, friendToken: FRIEND_TOKEN }),
    asked("off", "cancelled"), asked("wait", "pending"), asked("queue", "waitlisted"),
    asked("refund", "cancelled", { payment: { status: "refund_due", amount: 400, method: "cash" } }),
    asked("been", "approved", { checkedIn: true }), asked("closed-room", "approved", { checkedIn: true }),
    asked("old-a", "declined"), asked("old-b", "pending"), asked("old-c", "approved"),
  ],
};

test("My gatherings puts what matters first, says where each one stands, and offers the next step", async ({ page }) => {
  await page.clock.install({ time: new Date(NOW) });
  await mockLiveBackend(page, true, true, everyPlan);
  await page.goto("/my-gatherings");
  const row = (title: string) => page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: title }) });
  await expect(page.getByRole("region", { name: "Terrace carrom" })).toContainText("Starts in 2 h 30 min");
  expect(await page.locator(".mg-group > h2").allTextContents()).toEqual(["Pay to keep your place", "Coming up", "Waiting for an answer", "Past and closed"]);
  await expect(row("Supper club")).toContainText("Pay ₹409.44 online by Fri, 2 Jan, 6 pm");
  await expect(row("Supper club").getByRole("button")).toHaveCount(2); // Pay now and Room; the pass waits for payment.
  await expect(row("Sunday sketching")).toContainText("You and Kabir are going");
  await expect(row("Clay for beginners").getByRole("button", { name: "Send +1 link" })).toBeVisible();
  await expect(row("Monsoon playlist swap")).toContainText("Cancelled by the host");
  await expect(row("Monsoon playlist swap").getByRole("button")).toHaveCount(0);
  await expect(row("heritage walk")).toContainText("Waiting for Kabir to say yes");
  await expect(row("Tabla circle")).toContainText("You're on the waitlist");
  await expect(row("Pottery evening")).toContainText("Mira owes you ₹400");
  await expect(row("Book swap")).toContainText("You were there");
  await expect(row("Book swap").getByRole("button", { name: "Feedback" })).toBeVisible();
  await expect(row("Chai and chess").getByRole("button", { name: "Room" })).toHaveCount(0);
  // The oldest are a tap away, and only today's next step is orange.
  await expect(row("Old gathering a")).toHaveCount(0);
  await page.getByRole("button", { name: "Show all 6" }).click();
  await expect(row("Old gathering a")).toContainText("Your request wasn't accepted");
  await expect(page.locator(".mg .mf-btn:not(.mf-btn--quiet)")).toHaveText(["Entry pass"]);
  // The countdown keeps time while the page stays open.
  await page.clock.runFor(31 * 60_000);
  await expect(page.getByRole("region", { name: "Terrace carrom" })).toContainText("Starts in 1 h 59 min");
  // Anywhere on a row opens the gathering.
  await row("Sunday sketching").locator(".mf-cover").click({ force: true }); // The link covers the row.
  await expect(page).toHaveURL(/\/r\/duo\/?$/);
});

test("My gatherings fits every screen, light and dark", async ({ page }) => {
  test.setTimeout(60_000);
  await page.clock.install({ time: new Date(NOW) });
  await mockLiveBackend(page, true, true, everyPlan);
  await page.goto("/my-gatherings");
  await expect(page.getByRole("heading", { name: "Coming up" })).toBeVisible();
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => { document.querySelector(".live-shell")!.setAttribute("data-theme", t); }, theme);
    for (const [width, height] of [[320, 568], [360, 640], [390, 844], [768, 1024], [1280, 800]]) {
      await page.setViewportSize({ width, height });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `My gatherings at ${width}px`).toBe(true);
      await expect(page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "My gatherings" })).toHaveAttribute("aria-current", "page");
      const small = await page.locator(".mg :is(button, .mf-btn)").evaluateAll((all) => all.filter((b) => b.getBoundingClientRect().height < 44).length);
      expect(small, `small buttons at ${width}px`).toBe(0);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/plans-${theme}-${width}.png`, fullPage: true });
    }
    await expectAccessible(page);
  }
});

test("My gatherings with nothing in it, signed out, or failing to load says what to do", async ({ page }) => {
  await mockLiveBackend(page, true, true);
  await page.goto("/my-gatherings");
  await expect(page.getByRole("heading", { name: "No gatherings yet" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Find a gathering" })).toBeVisible();
  await expectAccessible(page);
  let down = true;
  await page.route("**/api/v1/state/", (route) => down ? route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ success: false, error: "Database unavailable" }) }) : route.fallback());
  await page.reload();
  await expect(page.getByText("We couldn't load your gatherings.")).toBeVisible();
  await expect(page.locator(".mg").getByRole("button", { name: "Sign in" })).toHaveCount(0);
  down = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "No gatherings yet" })).toBeVisible();
  await page.evaluate(() => localStorage.removeItem("sb-mock-auth-token"));
  await page.reload();
  await expect(page.getByText("Sign in to see your requests, confirmed places and entry passes.")).toBeVisible();
});

test("giving up a paid place says what happens to the money and the +1 first", async ({ page }) => {
  await page.clock.install({ time: new Date(NOW) });
  const paid = { status: "received", amount: 400, online: 400, method: "online" };
  await mockLiveBackend(page, true, true, { extraEvents: [booked("far", "2099-01-05", "Far off"), booked("near", "2099-01-02", "Tomorrow", { time: "10:00", end: "12:00" }), booked("ask", "2099-01-05", "Asked")], requests: [
    asked("far", "approved", { payment: { ...paid, amount: 800, online: 800 }, seats: 2, partnerName: "Kabir" }), asked("near", "approved", { payment: paid }), asked("ask", "pending")] });
  sent.cancelled = undefined;
  await page.goto("/events/#view=pass&event=far");
  await page.getByRole("button", { name: "I can't make it" }).click();
  const box = page.getByRole("group", { name: "Give up your place?" });
  await expect(box).toContainText("Your ₹800 goes back to the account you paid from. The payment fee isn't returned.");
  await expect(box).toContainText("Kabir loses their place too.");
  await expectAccessible(page);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "I can't make it" })).toBeFocused();
  await page.goto("/events/#view=pass&event=near");
  await page.getByRole("button", { name: "I can't make it" }).click();
  await expect(box).toContainText("It's less than 24 hours away, so your ₹400 won't be refunded.");
  await page.goto("/r/ask/");
  await page.getByRole("button", { name: "Cancel request" }).click();
  expect(sent.cancelled).toBeUndefined(); // Asked first.
  await page.getByRole("button", { name: "Yes, cancel it" }).click();
  await expect(page.getByText("Request cancelled.")).toBeVisible();
  expect(sent.cancelled).toBe("ask");
});

test("the bell opens notification settings, even from the profile itself", async ({ page }) => {
  await mockLiveBackend(page, true, true, { email: { verified: true } });
  const settings = page.locator("details", { has: page.getByRole("heading", { name: "Notifications" }) });
  for (const from of ["/my-gatherings", "/signin"]) {
    await page.goto(from);
    await page.getByRole("button", { name: "Notifications", exact: true }).click();
    await page.getByRole("link", { name: "Notification settings" }).click();
    await expect(settings).toHaveAttribute("open", "");
    await expect(page).toHaveURL(/\/signin\/?#notifications$/);
  }
});

const talk = (minutesAgo: number, user: string, senderName: string, text: string, more: object = {}) => {
  const at = new Date(Date.parse(NOW) - minutesAgo * 60_000).toISOString();
  return { id: `t${minutesAgo}`, eventId: "now", user, senderName, text, createdAt: at, updatedAt: at, ...more };
};
const busyRoom: MockOptions = {
  ...everyPlan,
  members: [{ id: "host-1", name: "Mira Kulkarni", role: "host" }, { id: "guest-1", name: "Mira", role: "guest" }, { id: "g2", name: "Kabir Shah", role: "guest" }, { id: "g3", name: "Venkatanarasimharajuvaripeta Krishnamoorthy", role: "guest" }],
  messages: [
    talk(1500, "host-1", "Mira Kulkarni", "Hello everyone! Six of us, one carrom board and a lot of chai."),
    talk(1499, "host-1", "Mira Kulkarni", "Gate code is 4417. Take the stairs on the left to the terrace, the lift stops at the third floor. Ring me if the gate is shut, and please keep it down on the stairs after nine.", { pinnedAt: new Date(NOW).toISOString() }),
    talk(1400, "g2", "Kabir Shah", "Can I bring samosas?"),
    talk(1390, "guest-1", "Mira", "Please do"),
    talk(1389, "guest-1", "Mira", "I'll bring the good chutney"),
    talk(60, "g3", "Venkatanarasimharajuvaripeta Krishnamoorthy", "Here's the way in: https://maps.app.goo.gl/averyveryveryverylonglinkthatkeepsgoingandgoing1234567890."),
    talk(20, "g2", "Kabir Shah", "", { deleted: true, removedByHost: true }),
    talk(4, "guest-1", "Mira", "Leaving in ten"),
  ],
};

test("the room: links open, the pinned message opens in full, names lead to profiles, and a draft waits", async ({ page }) => {
  await page.clock.install({ time: new Date(NOW) });
  await mockLiveBackend(page, true, true, busyRoom);
  await page.goto("/events/#view=room&event=now");
  const log = page.getByRole("log");
  const link = log.getByRole("link", { name: /maps\.app\.goo\.gl/ });
  await expect(link).toHaveAttribute("href", "https://maps.app.goo.gl/averyveryveryverylonglinkthatkeepsgoingandgoing1234567890");
  await expect(link).toHaveAttribute("rel", /noopener/);
  await expect(log.getByRole("link", { name: "Kabir Shah" }).first()).toHaveAttribute("href", "/u/g2");
  const pinned = page.getByRole("note", { name: "Pinned message" });
  await expect(pinned).toContainText("Pinned by Mira");
  await expect(pinned.getByRole("button", { name: "Show all" })).toHaveCount(0); // It fits here.
  await page.setViewportSize({ width: 390, height: 844 });
  await pinned.getByRole("button", { name: "Show all" }).click();
  await expect(pinned.getByRole("button", { name: "Show less" })).toBeVisible();
  // A quick message goes once.
  await page.getByRole("button", { name: "I'm here" }).click();
  await expect(log.getByText("I'm here")).toBeVisible();
  await expect(page.getByRole("button", { name: "I'm here" })).toHaveCount(0);
  await page.getByLabel(/^Message /).fill("Half a thought");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole("button", { name: "Entry pass" }).click();
  await page.getByRole("button", { name: "Open room" }).click();
  await expect(page.getByLabel(/^Message /)).toHaveValue("Half a thought");
});

test("when messages can't load the room says so instead of looking empty, and a dropped check doesn't leave an error behind", async ({ page }) => {
  await page.clock.install({ time: new Date(NOW) });
  await mockLiveBackend(page, true, true, busyRoom);
  let down = true;
  await page.route("**/api/v1/events/now/messages/**", (route) => down ? route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ success: false, error: "Database unavailable" }) }) : route.fallback());
  await page.goto("/events/#view=room&event=now");
  await expect(page.getByRole("heading", { name: "Messages didn't load" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Say hello" })).toHaveCount(0);
  down = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Leaving in ten")).toBeVisible();
  down = true;
  const stuck = page.getByText("New messages aren't coming through. Still trying.");
  for (let i = 0; i < 12 && !(await stuck.isVisible()); i++) { await page.clock.runFor(61_000); await page.waitForTimeout(100); }
  await expect(stuck).toBeVisible();
  await expect(page.getByText("Database unavailable")).toHaveCount(0);
  down = false;
  for (let i = 0; i < 5 && await stuck.isVisible(); i++) { await page.clock.runFor(61_000); await page.waitForTimeout(100); }
  await expect(stuck).toHaveCount(0);
});

test("a room that isn't open says why", async ({ page }) => {
  test.setTimeout(60_000);
  await page.clock.install({ time: new Date(NOW) });
  await mockLiveBackend(page, true, true, everyPlan);
  for (const [id, text] of [["wait", "The room opens as soon as Kabir says yes."], ["off", "The gathering was cancelled."], ["queue", "The room opens if you move up from the waitlist"], [event.id, "Only the host and confirmed guests can see it."]]) {
    await page.goto("about:blank");
    await page.goto(`/events/#view=room&event=${id}`);
    await expect(page.getByText(text)).toBeVisible();
    await expect(page.getByLabel(/^Message /)).toHaveCount(0);
  }
  await expectAccessible(page);
});

test("on a phone the room fills the screen, Enter starts a new line, and details take the chat's place", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.clock.install({ time: new Date(NOW) });
  await mockLiveBackend(page, true, true, busyRoom);
  await page.goto("/events/#view=room&event=now");
  const composer = page.getByLabel(/^Message /);
  await expect(composer).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("log").getByText("Leaving in ten")).toBeInViewport({ ratio: 1 }); // Opens at the newest.
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeHidden();
  // With the keyboard up there is little height left, and the conversation keeps most of it.
  await page.setViewportSize({ width: 360, height: 350 });
  await expect.poll(async () => (await page.locator(".rm-scroll").boundingBox())!.height).toBeGreaterThan(150);
  await expect(page.getByRole("log").getByText("Leaving in ten")).toBeInViewport({ ratio: 1 });
  await expect(composer).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 360, height: 640 });
  await composer.fill("One");
  await composer.press("Enter");
  await composer.pressSequentially("two");
  await expect(composer).toHaveValue("One\ntwo");
  await page.getByRole("button", { name: "Send message" }).tap();
  await expect(page.getByRole("log").getByText(/One\s+two/)).toBeInViewport({ ratio: 1 });
  await page.getByLabel("Actions for message from You").last().tap();
  await expect(page.getByRole("button", { name: "Delete" })).toBeInViewport({ ratio: 1 });
  await page.getByRole("button", { name: "Details" }).tap();
  await expect(page.getByRole("heading", { name: "Who's in" })).toBeVisible();
  await expect(composer).toBeHidden();
  await expect(page.getByText("Flat 4, Sahyadri Apartments")).toBeVisible();
  await page.getByRole("button", { name: "Chat" }).tap();
  await expect(composer).toBeVisible();
  await context.close();
});

test("the room fits every screen, light and dark", async ({ page }) => {
  test.setTimeout(60_000);
  await page.clock.install({ time: new Date(NOW) });
  await mockLiveBackend(page, true, true, busyRoom);
  await page.goto("/events/#view=room&event=now");
  await expect(page.getByText("Leaving in ten")).toBeVisible();
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => { document.querySelector(".live-shell")!.setAttribute("data-theme", t); }, theme);
    for (const [width, height] of [[320, 568], [390, 844], [844, 390], [768, 1024], [1280, 800]]) {
      await page.setViewportSize({ width, height });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `room at ${width}px`).toBe(true);
      await expect(page.getByLabel(/^Message /)).toBeInViewport({ ratio: 1 });
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/room-${theme}-${width}.png` });
      const toggle = page.getByRole("button", { name: "Details" });
      if (!(await toggle.isVisible())) continue;
      await toggle.click();
      await expect(page.getByRole("heading", { name: "Who's in" })).toBeVisible();
      expect(await page.evaluate(() => [...document.querySelectorAll(".rm-details, .rm-scroll")].every((e) => e.scrollWidth <= e.clientWidth)), `details at ${width}px`).toBe(true);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/details-${theme}-${width}.png` });
      await page.getByRole("button", { name: "Chat" }).click();
    }
    await expectAccessible(page);
  }
});

const VERY_LONG = "Venkatanarasimharajuvaripeta Krishnamoorthy";
const longBio = "I run small sketching and board game evenings on my terrace in Kothrud.\nBeginners always welcome. Bring a friend, or come alone and leave with a few.";
const upcomingHosted = [
  { ...event, photo: "/images/landing/carrom.webp" }, { ...event, id: "u2", title: "Sunday sketching at the old fort", category: "Creative", date: "2099-01-04", photo: "/images/landing/sketch.webp", spotsLeft: 4 },
  { ...event, id: "u3", title: "Monsoon playlist swap", category: "Music", date: "2099-01-09", priceInr: 200 },
];

test("a profile tells a failed load from a missing person, and shows people their own as others see it", async ({ page }) => {
  await mockLiveBackend(page, true, true, { people: { "host-1": hostPerson, "guest-1": { name: "Mira", host: true, hosted: 1, ratingCount: 1 } } });
  let down = true;
  await page.route("**/api/v1/people/host-1/", (route) => down ? route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ success: false, error: "Database unavailable" }) }) : route.fallback());
  await page.goto("/u/host-1");
  await expect(page.getByRole("heading", { name: "This profile didn't load" })).toBeVisible();
  await expectAccessible(page);
  down = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Hosted 4 gatherings. Rated 4.8 out of 5.")).toBeVisible();
  await page.goto("/u/nobody");
  await expect(page.getByRole("heading", { name: "Profile not found" })).toBeVisible();
  await page.goto("/u/guest-1");
  await expect(page.getByText("This is how others see your profile.")).toBeVisible();
  await expect(page.getByText("Your average rating shows here once you have 3 ratings.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Follow" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "More" })).toHaveCount(0);
  await expectAccessible(page);
});

test("a report that fails to send keeps what was written, and following signed out asks to sign in", async ({ page }) => {
  await mockLiveBackend(page, true, true, { people: { "host-1": hostPerson } });
  let down = true;
  await page.route("**/api/v1/people/host-1/report/", (route) => down ? route.abort() : route.fallback());
  await page.goto("/u/host-1");
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("button", { name: "Report Mira K." }).click();
  const box = page.getByLabel("What happened?");
  await expect(box).toBeFocused();
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByText("Tell us what happened first.")).toBeVisible();
  await box.fill("Asked for money on the side.");
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByText("Your report didn't send.")).toBeVisible();
  await expect(box).toHaveValue("Asked for money on the side.");
  await expectAccessible(page);
  down = false;
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByText("Report sent.")).toBeVisible();
  await expect(box).toHaveCount(0);
});

test("signed out, a profile can be read and following leads to signing in", async ({ page }) => {
  await mockLiveBackend(page, false, false, { people: { "host-1": hostPerson } });
  await page.goto("/u/host-1");
  await expect(page.getByRole("button", { name: "More" })).toHaveCount(0);
  await page.getByRole("button", { name: "Follow" }).click();
  await expect(page).toHaveURL(/\/signin\/?\?next=%2Fu%2Fhost-1/);
});

const been = booked("been", "2098-12-20", "Book swap", { photo: "/images/landing/books.webp" });
test("a guest rates the host, and sees what the host said only after sending", async ({ page }) => {
  await page.clock.install({ time: new Date(NOW) });
  await mockLiveBackend(page, true, true, { extraEvents: [been], requests: [asked("been", "approved", { checkedIn: true })],
    reviews: [{ eventId: "been", from: "host-1", to: "guest-1", rating: 5, tags: ["Joined in"] }] });
  sent.reviews = [];
  await page.goto("/my-gatherings");
  await page.getByRole("button", { name: "Feedback, Book swap" }).click();
  await expect(page.getByRole("heading", { name: "How was it?" })).toBeVisible();
  await expect(page.getByText("Mira sees your rating only after rating you too.")).toBeVisible();
  await expect(page.getByText("Joined in")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Send rating" })).toHaveCount(0);
  await page.getByRole("radio", { name: "2 of 5, not great" }).click();
  await page.getByRole("checkbox", { name: "Started late" }).check();
  await expect(page.getByRole("link", { name: "report it from Mira's profile" })).toHaveAttribute("href", "/u/host-1");
  // Changing their mind to a good rating takes the complaint back.
  await page.getByRole("radio", { name: "5 of 5, loved it" }).click();
  await expect(page.getByRole("checkbox", { name: "Started late" })).toHaveCount(0);
  await page.getByRole("checkbox", { name: "Welcoming" }).check();
  await expectAccessible(page);
  // A failed send keeps everything.
  await page.route("**/api/v1/events/been/reviews/", (route) => route.request().method() === "POST" ? route.abort() : route.fallback(), { times: 1 });
  await page.getByRole("button", { name: "Send rating" }).click();
  await expect(page.getByText("Your rating didn't send.")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Welcoming" })).toBeChecked();
  await page.getByRole("button", { name: "Send rating" }).click();
  await expect(page.getByText("Joined in")).toBeVisible();
  expect(sent.reviews).toEqual([{ eventId: "been", from: "guest-1", to: "host-1", rating: 5, tags: ["Welcoming"] }]);
  await expect(page.getByRole("link", { name: "Find your next gathering" })).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expectAccessible(page);
});

const cameToMine: MockOptions = {
  extraEvents: [booked("mine", "2098-12-20", "Sunday sketching at the old fort", { host: "guest-1", photo: "/images/landing/sketch.webp" })],
  requests: [["g1", "Kabir Shah", true], ["g2", VERY_LONG, true], ["g3", "Zoya Ali", true], ["g4", "Absent Guest", false]].map(([user, guestName, checkedIn]) =>
    ({ id: `r-${user}`, eventId: "mine", user, guestName, checkedIn, status: "approved", note: "", token: "" })),
  reviews: [{ eventId: "mine", from: "guest-1", to: "g3", rating: 4, tags: ["On time", "Helped out"] }],
};
test("a host rates each guest who came, one at a time, by keyboard too", async ({ page }) => {
  await page.clock.install({ time: new Date(NOW) });
  await mockLiveBackend(page, true, true, cameToMine);
  sent.reviews = [];
  await page.goto("/events/#view=reviews&event=mine");
  await expect(page.getByText("1 of 3 rated")).toBeVisible();
  await expect(page.getByText("Absent Guest")).toHaveCount(0);
  await expect(page.getByText("Nothing yet. If Zoya rates you, you'll both see what the other said.")).toBeVisible();
  const kabir = page.getByRole("group", { name: "Rate Kabir Shah" });
  await kabir.getByRole("radio", { name: /^3 of 5/ }).focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowRight");
  await expect(kabir.getByRole("radio", { name: /^4 of 5/ })).toBeChecked();
  await expect(page.getByRole("button", { name: "Send rating" })).toHaveCount(1);
  await page.getByRole("group", { name: `Rate ${VERY_LONG}` }).getByRole("radio", { name: /^5 of 5/ }).click();
  await expect(page.getByRole("button", { name: "Send rating" })).toHaveCount(1); // Only the one being rated.
  await page.getByRole("button", { name: "Send rating" }).click();
  await expect(page.getByText("2 of 3 rated")).toBeVisible();
  await expect(kabir.getByRole("radio", { name: /^4 of 5/ })).toBeChecked(); // Kabir's stars are still there.
  await kabir.getByRole("radio", { name: /^4 of 5/ }).click();
  await page.getByRole("button", { name: "Send rating" }).click();
  await expect(page.getByText("You've rated everyone who came.")).toBeVisible();
  expect(sent.reviews!.map((r) => [r.to, r.rating])).toEqual([["g2", 5], ["g1", 4]]);
  await expect(page.getByRole("link", { name: "Host another" })).toBeVisible();
});

test("feedback that isn't open says why, and a failed load never looks empty", async ({ page }) => {
  test.setTimeout(60_000);
  await page.clock.install({ time: new Date(NOW) });
  await mockLiveBackend(page, true, true, everyPlan);
  for (const [id, text] of [["now", "You can leave feedback after the gathering day."], ["old-c", "You weren't checked in"], ["off", "The host and confirmed guests can leave feedback."], ["old-a", "The host and confirmed guests can leave feedback."]]) {
    await page.goto("about:blank");
    await page.goto(`/events/#view=reviews&event=${id}`);
    await expect(page.getByText(text)).toBeVisible();
    await expect(page.getByRole("radio")).toHaveCount(0);
  }
  await expectAccessible(page);
  let down = true;
  await page.route("**/api/v1/events/been/reviews/", (route) => down ? route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ success: false, error: "Database unavailable" }) }) : route.fallback());
  await page.goto("about:blank");
  await page.goto("/events/#view=reviews&event=been");
  await expect(page.getByRole("heading", { name: "Feedback didn't load" })).toBeVisible();
  await expect(page.getByText("Database unavailable")).toHaveCount(0);
  down = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("radio")).toHaveCount(5);
});

for (const [name, path, ready, open] of [
  ["a host's profile", "/u/host-1", "Coming up", "More"], ["a guest's profile", "/u/g2", "No gatherings yet.", "More"], ["a blocked profile", "/u/g9", "Unblock", ""], ["feedback", "/events/#view=reviews&event=mine", "1 of 3 rated", "star"],
] as const) test(`${name} fits every screen, light and dark`, async ({ page }) => {
  test.setTimeout(60_000);
  await page.clock.install({ time: new Date(NOW) });
  await mockLiveBackend(page, true, true, { ...cameToMine, blocked: [{ id: "g9", name: "Kabir S." }], people: {
    "host-1": { ...hostPerson, bio: longBio, avatar: "/images/landing/clay.webp", upcoming: upcomingHosted, socials: { instagram: "mirasketchesineverycityofindia", linkedin: "mira-k" } },
    g2: { name: "Venkatanarasimharajuvaripeta K." }, g9: { name: "Kabir S.", bio: "New in Pune." } } });
  await page.goto(path);
  await expect(page.getByText(ready, { exact: true })).toBeVisible();
  if (open === "More") await page.getByRole("button", { name: "More" }).click();
  if (open === "star") { await page.getByRole("radio", { name: /^2 of 5/ }).first().click(); }
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => { document.querySelector(".live-shell")!.setAttribute("data-theme", t); }, theme);
    for (const [width, height] of [[320, 568], [360, 640], [390, 844], [768, 1024], [1280, 800]]) {
      await page.setViewportSize({ width, height });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} at ${width}px`).toBe(true);
      const small = await page.locator(".pp, .rv").evaluateAll((all) => all.flatMap((e) => [...e.querySelectorAll("button, .mf-btn, .rv-stars label, .pp-socials a")]).filter((b) => b.getBoundingClientRect().height < 44 || b.getBoundingClientRect().width < 44).length);
      expect(small, `small targets at ${width}px`).toBe(0);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name.replace(/\W+/g, "-")}-${theme}-${width}.png`, fullPage: true });
    }
    await expectAccessible(page);
  }
});

test("coming back from DigiLocker without being verified says why, next to the button", async ({ page }) => {
  await mockLiveBackend(page, true, true, { hostVerified: false });
  for (const [result, text] of [["cancelled", "The check wasn't finished."], ["expired", "longer than 10 minutes"], ["not_linked", "isn't linked to an Aadhaar number"], ["duplicate", "already linked to another Mehfil account"], ["something-new", "The check didn't go through."]]) {
    await page.goto("about:blank");
    await page.goto(`/host/?verification=${result}`);
    await expect(page.locator(".hs-id [role=alert]")).toContainText(text);
    await expect(page.getByRole("button", { name: "Verify with DigiLocker" })).toBeVisible();
    expect(new URL(page.url()).search).toBe("");
  }
  await expectAccessible(page);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.reload();
  await page.goto("/host/?verification=expired");
  await expect(page.locator(".hs-id [role=alert]")).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 1280, height: 720 });
  // Opening it can fail too, and says so in the same place.
  await page.route("**/api/v1/host/verification/", (route) => route.request().method() === "POST" ? route.abort() : route.fallback());
  await page.getByLabel(/I agree to share/).check();
  await page.getByRole("button", { name: "Verify with DigiLocker" }).click();
  await expect(page.locator(".hs-id [role=alert]")).toContainText("DigiLocker didn't open.");
  await expect(page.getByRole("button", { name: "Verify with DigiLocker" })).toBeEnabled();
});

test("a failed check of DigiLocker or Razorpay is never shown as not available", async ({ page }) => {
  await mockLiveBackend(page, true, true, { hostVerified: false });
  let down = true;
  await page.route(/\/api\/v1\/host\/(verification|payments)\/$/, (route) => down ? route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ success: false, error: "Database unavailable" }) }) : route.fallback());
  await page.goto("/create");
  await expect(page.getByText("We couldn't check whether DigiLocker is available.")).toBeVisible();
  await expect(page.getByText("aren't open yet")).toHaveCount(0);
  down = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await page.getByLabel(/I agree to share/).check();
  down = true;
  await page.route("**/api/v1/host/verification/", (route) => route.request().method() === "POST" ? route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { url: "/host/" } }) }) : route.fallback());
  await page.route("**/api/v1/users/me/", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { id: "guest-1", phone: "+919000000001", name: "Mira", email: "m@example.com", dob: "1990-01-01", verified: true, hostVerified: true } }) }));
  await page.getByRole("button", { name: "Verify with DigiLocker" }).click();
  await expect(page.getByText("We couldn't check your online payments.")).toBeVisible();
  down = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("button", { name: "Connect Razorpay" })).toBeVisible();
});

test("connecting Razorpay while creating a gathering brings the host back to where they were", async ({ page }) => {
  await mockLiveBackend(page, true, true, {});
  await page.route("https://auth.razorpay.test/**", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<title>Razorpay</title><p>Connect</p>" }));
  await page.goto("/create");
  await page.getByLabel("Title").fill("Terrace supper");
  await page.getByRole("radio", { name: "Food" }).check();
  await page.getByLabel("Description").fill("A long table and too much food.");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Date", { exact: true }).fill("2099-01-02");
  await page.getByLabel("Start time").fill("18:00");
  await page.getByLabel("End time").fill("20:00");
  await page.getByLabel("City").fill("Pune");
  await page.getByLabel("Neighbourhood").fill("Kothrud");
  await page.getByLabel("Exact address").fill("Community hall, Kothrud");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel(/^Priced/).check();
  await page.getByLabel("Price per guest (₹)").fill("350");
  await page.getByLabel(/Full amount online/).check();
  await page.getByRole("button", { name: "Connect Razorpay" }).click();
  await page.waitForURL(/auth\.razorpay\.test/);
  await page.goto("/host/?payments=connected");
  await expect(page.getByRole("heading", { name: "How many, and how much?" })).toBeVisible();
  await expect(page.getByText("Razorpay connected. You can now take payments online for priced gatherings.")).toBeVisible();
  await expect(page.getByLabel("Price per guest (₹)")).toHaveValue("350");
  await expect(page.getByLabel(/Full amount online/)).toBeChecked();
  await expect(page).toHaveURL(/draft=draft-1/);
  // Days later, or in another tab, it's still there as a draft.
  await expect(page.getByRole("button", { name: "Draft saved" })).toBeVisible();
  await page.evaluate(() => sessionStorage.removeItem("mehfil-unfinished-gathering"));
  await page.reload();
  await expect(page.getByLabel("Title")).toHaveValue("Terrace supper");
});

test("disconnecting Razorpay asks first, says when it can't, and warns about gatherings that count on it", async ({ page }) => {
  const mine = { ...event, id: "mine-pay", title: "Supper club", host: "guest-1", priceInr: 300, paymentMode: "online" };
  const gateway = { connected: true, settling: true };
  await mockLiveBackend(page, true, true, { extraEvents: [mine], gateway });
  await page.goto("/host/");
  await page.getByText("Online payments", { exact: true }).click();
  await page.getByRole("button", { name: "Disconnect" }).click();
  await expect(page.getByText("New guests will pay you at the venue instead.")).toBeVisible();
  await page.getByRole("button", { name: "Disconnect", exact: true }).click();
  await expect(page.getByText("Some guests have paid or are paying you online.")).toBeVisible();
  await expect(page.getByText("Razorpay connected")).toBeVisible();
  await expectAccessible(page);
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await mockLiveBackend(page, true, true, { extraEvents: [mine], gateway: { connected: true } });
  await page.getByRole("button", { name: "Disconnect", exact: true }).click();
  await expect(page.getByText("Razorpay disconnected. New guests pay at the venue.")).toBeVisible();
  await page.goto("about:blank");
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await mockLiveBackend(page, true, true, { extraEvents: [mine] });
  await page.goto("/host/");
  // Opens by itself, because someone is about to be surprised.
  const warning = page.getByText("Razorpay isn't connected, so new guests for Supper club pay you at the venue.");
  await expect(warning).toBeVisible();
  await expect(warning).toHaveCSS("color", "rgb(180, 35, 35)"); // A warning, not grey small print.
  if (process.env.SHOTS) await page.locator("#online-payments").screenshot({ path: `${process.env.SHOTS}/gateway.png` });
});

for (const [name, signedIn, options, ready] of [
  ["hosting, signed out", false, {}, "Host something small"], ["the ID check", true, { hostVerified: false }, "One check, then you can host"], ["a new host's first visit", true, { profileName: VERY_LONG, gateway: { connected: true } }, `You can host now, ${VERY_LONG.split(" ")[0]}`],
] as Array<[string, boolean, MockOptions, string]>) test(`${name} fits every screen, light and dark`, async ({ page }) => {
  test.setTimeout(60_000);
  await mockLiveBackend(page, signedIn, true, options);
  await page.goto(name === "the ID check" ? "/host/?verification=expired" : "/host/");
  await expect(page.getByRole("heading", { name: ready })).toBeVisible();
  if (signedIn) await expect(page.getByText(name === "the ID check" ? "I agree to share" : "Razorpay connected")).toBeVisible();
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => { document.querySelector(".live-shell")!.setAttribute("data-theme", t); }, theme);
    for (const [width, height] of [[320, 568], [360, 640], [390, 844], [768, 1024], [1280, 800]]) {
      await page.setViewportSize({ width, height });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} at ${width}px`).toBe(true);
      const small = await page.locator(".hs").evaluateAll((all) => all.flatMap((e) => [...e.querySelectorAll("button, .mf-btn, .hs-agree")]).filter((b) => b.getBoundingClientRect().height < 44).length);
      expect(small, `small targets at ${width}px`).toBe(0);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name.replace(/\W+/g, "-")}-${theme}-${width}.png`, fullPage: true });
    }
    await expectAccessible(page);
  }
});

// ---------------------------------------------------------------------------
// Creating and editing a gathering
// ---------------------------------------------------------------------------
const wholePlan = {
  title: "Carrom and chai on the terrace", category: "Games", description: "Two boards, one kettle.", photo: "/images/landing/carrom.webp",
  date: "2099-01-04", time: "18:00", end: "20:30", city: "Pune", area: "Kothrud", meetingPoint: "Library gate", address: "4th floor, Sai Residency",
  questions: ["Have you played before?"], capacity: "8", pricing: "venue", price: "200", payMode: "venue", includes: "Chai", rules: "Be on time.",
};
const failing = { status: 503, contentType: "application/json", body: JSON.stringify({ success: false, error: "Database unavailable" }) };

test("the preview follows what the host types, and a photo shows before it has uploaded", async ({ page }) => {
  await mockLiveBackend(page, true, true);
  await page.route("https://mock.supabase.co/storage/**", (route) => route.fulfill({ path: "public/images/landing/carrom.webp" }));
  await page.goto("/create");
  const preview = page.getByRole("complementary", { name: "Preview" });
  await page.getByLabel("Title").fill("Carrom night");
  await expect(preview.getByRole("heading", { name: "Carrom night" })).toBeVisible();
  await page.getByRole("radio", { name: "Games" }).check();
  await expect(preview.locator(".mf-cover-photo")).toHaveAttribute("src", "/images/games-small.webp");
  const photo = page.getByLabel("Add a photo");
  await photo.setInputFiles({ name: "notes.pdf", mimeType: "application/pdf", buffer: Buffer.from("x") });
  await expect(page.getByText("That file type doesn't work here.")).toBeVisible();
  await photo.setInputFiles({ name: "broken.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not a photo") });
  await expect(page.getByText("We couldn't open that photo.")).toBeVisible();
  let finish = () => {};
  const held = new Promise<void>((resolve) => { finish = resolve; });
  await page.route("**/api/v1/uploads/cover/", async (route) => { await held; await route.fallback(); });
  await photo.setInputFiles("public/images/landing/carrom.webp");
  await expect(page.getByText("Uploading", { exact: true })).toBeVisible();
  await expect(preview.locator(".mf-cover-photo")).toHaveAttribute("src", /^blob:/);
  finish();
  await expect(page.getByLabel("Change photo")).toBeAttached();
  await expect(preview.locator(".mf-cover-photo")).toHaveAttribute("src", /event-covers\/guest-1\/cover-thumb\.jpg$/);
  await page.unroute("**/api/v1/uploads/cover/");
  await page.route("**/api/v1/uploads/cover/", (route) => route.fulfill(failing));
  await page.getByLabel("Change photo").setInputFiles("public/images/landing/chai.webp");
  await expect(page.getByText("Your photo didn't upload.")).toBeVisible();
  await expect(preview.locator(".mf-cover-photo")).toHaveAttribute("src", /event-covers/); // The one before is still there.
  await page.getByRole("button", { name: "Remove" }).click();
  await expect(preview.locator(".mf-cover-photo")).toHaveAttribute("src", "/images/games-small.webp");
});

test("the city can be chosen from the list with the keyboard or a tap", async ({ page }) => {
  await mockLiveBackend(page, true, true, { drafts: [{ id: "d1", data: { ...wholePlan, city: "" }, updatedAt: "2026-12-20T10:00:00Z" }] });
  await page.goto("/create?draft=d1");
  await page.getByRole("button", { name: "When and where" }).click();
  const city = page.getByRole("combobox", { name: "City" });
  await city.pressSequentially("pun");
  await expect(page.getByRole("option", { name: /Pune/ })).toBeVisible();
  await expectAccessible(page);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(city).toHaveValue("Pune");
  await expect(page.getByRole("option")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "When and where?" })).toBeVisible(); // Enter chose the city; it didn't move on.
  await city.fill("pun");
  await page.getByRole("option", { name: /Pune/ }).click();
  await expect(city).toHaveValue("Pune");
  await city.fill("pun");
  await expect(page.getByRole("option")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("option")).toHaveCount(0);
  await expect(page.getByText("Sunday, 4 January, 6 pm to 8:30 pm. That's 2 hours 30 min, India time.")).toBeVisible();
});

test("a time that has already passed today is caught on the form", async ({ page }) => {
  await page.clock.install({ time: new Date(NOW) });
  const today = new Date(NOW).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  await mockLiveBackend(page, true, true, { drafts: [{ id: "d1", data: { ...wholePlan, date: today, time: "00:01" }, updatedAt: "2026-12-20T10:00:00Z" }] });
  await page.goto("/create?draft=d1");
  await page.getByRole("button", { name: "Check it" }).click();
  await page.getByRole("button", { name: "Publish gathering" }).click();
  await expect(page.getByRole("heading", { name: "When and where?" })).toBeVisible();
  await expect(page.getByText("That time has already passed today.")).toBeVisible();
  await expect(page.getByLabel("Start time")).toBeFocused();
  await page.getByLabel("Start time").fill("23:30");
  await page.getByLabel("End time").fill("01:00");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText(/Gatherings finish the same day/)).toBeVisible();
});

test("nothing typed is lost by leaving: a title makes it a draft, and without one this tab keeps it", async ({ page }) => {
  await mockLiveBackend(page, true, true, { extraEvents: [{ ...event, id: "mine-1", title: "Sunday sketching", host: "guest-1" }] });
  await page.goto("/create");
  await page.getByLabel("Description").fill("A long table and too much food.");
  await page.getByRole("link", { name: "Host studio" }).click();
  await expect(page.getByRole("heading", { name: "Sunday sketching" })).toBeVisible();
  await page.getByRole("link", { name: "Host a gathering" }).click();
  await expect(page.getByText("We kept what you'd written.")).toBeVisible();
  await expect(page.getByLabel("Description")).toHaveValue("A long table and too much food.");
  await page.getByRole("button", { name: "Start again" }).click();
  await expect(page.getByLabel("Description")).toHaveValue("");
  await page.getByLabel("Description").fill("Second try.");
  await page.reload();
  await expect(page.getByLabel("Description")).toHaveValue("Second try.");
  await page.getByLabel("Title").fill("Terrace supper");
  await page.getByRole("link", { name: "Discover" }).click();
  await expect(page.getByText("Draft saved. You'll find it in Host studio.")).toBeVisible();
  await page.goto("/host/");
  await expect(page.getByRole("heading", { name: "Terrace supper" })).toBeVisible();
});

test("a draft saves itself, and says so when it can't", async ({ page }) => {
  await mockLiveBackend(page, true, true);
  await page.goto("/create");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Add a title, so you can find the draft again.")).toBeVisible();
  await page.getByLabel("Title").fill("Terrace supper");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByRole("button", { name: "Draft saved" })).toBeVisible();
  await page.getByLabel("Description").fill("Bring a dish.");
  await expect(page.getByRole("button", { name: "Save draft" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Draft saved" })).toBeVisible(); // By itself, a moment later.
  await page.route("**/api/v1/host/drafts/", (route) => route.request().method() === "POST" ? route.fulfill(failing) : route.fallback());
  await page.getByLabel("Description").fill("Bring a dish and a chair.");
  await expect(page.locator(".cr-bar [role=alert]")).toHaveText("This isn't saved yet. Check your connection and try again.");
  await page.unroute("**/api/v1/host/drafts/");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.locator(".cr-bar [role=alert]")).toHaveCount(0);
  await page.reload();
  await expect(page.getByLabel("Description")).toHaveValue("Bring a dish and a chair.");
});

test("a draft that didn't load, was deleted, or a gathering that has started each say so", async ({ page }) => {
  await mockLiveBackend(page, true, true, { extraEvents: [{ ...event, id: "old", host: "guest-1", date: "2000-01-01" }], drafts: [{ id: "d1", data: wholePlan, updatedAt: "2026-12-20T10:00:00Z" }] });
  let down = true;
  await page.route("**/api/v1/host/drafts/", (route) => down ? route.fulfill(failing) : route.fallback());
  await page.goto("/create?draft=d1");
  await expect(page.getByRole("heading", { name: "Your draft didn't load" })).toBeVisible();
  await expect(page.getByText("Database unavailable")).toHaveCount(0);
  await expectAccessible(page);
  down = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByLabel("Title")).toHaveValue(wholePlan.title);
  await page.goto("/create?draft=gone");
  await expect(page.getByRole("heading", { name: "That draft isn't here" })).toBeVisible();
  await page.goto("/create?draft=edit%3Aold");
  await expect(page.getByRole("heading", { name: "This gathering can't be changed" })).toBeVisible();
  await page.getByRole("link", { name: "Back to Host studio" }).click();
  await expect(page).toHaveURL(/\/host\/?$/);
});

test("when publishing is refused, the reason is in our words and next to the field", async ({ page }) => {
  await mockLiveBackend(page, true, true, { drafts: [{ id: "d1", data: wholePlan, updatedAt: "2026-12-20T10:00:00Z" }] });
  let answer: object = failing;
  await page.route("**/api/v1/events/", (route) => route.request().method() === "POST" ? route.fulfill(answer) : route.fallback());
  await page.goto("/create?draft=d1");
  await page.getByRole("button", { name: "Check it" }).click();
  await page.getByRole("button", { name: "Publish gathering" }).click();
  await expect(page.locator(".cr-bar [role=alert]")).toContainText("That didn't publish. Everything you've written is still here");
  await expect(page.getByText("Database unavailable")).toHaveCount(0);
  answer = { status: 400, contentType: "application/json", body: JSON.stringify({ success: false, error: "Choose a supported city" }) };
  await page.getByRole("button", { name: "Publish gathering" }).click();
  await expect(page.getByText("Choose a city from the list.")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "City" })).toBeFocused();
});

for (const [name, at] of [["the plan", 0], ["when and where", 1], ["who can join", 2], ["group and price", 3], ["check it", 4]] as const) test(`creating a gathering fits every screen, light and dark: ${name}`, async ({ page }) => {
  test.setTimeout(60_000);
  await mockLiveBackend(page, true, true, { drafts: [{ id: "d1", data: { ...wholePlan, title: at === 4 ? VERY_LONG.slice(0, 90) : wholePlan.title, photo: at === 0 ? "" : wholePlan.photo, payMode: at === 3 ? "deposit" : "venue" }, updatedAt: "2026-12-20T10:00:00Z" }] });
  await page.goto("/create?draft=d1");
  await page.locator(".cr-steps button").nth(at).click();
  await expect(page.getByText(`New gathering, step ${at + 1} of 5`)).toBeVisible();
  if (at === 3) await expect(page.getByRole("button", { name: "Connect Razorpay" })).toBeVisible();
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => { document.querySelector(".live-shell")!.setAttribute("data-theme", t); }, theme);
    for (const [width, height] of [[320, 568], [360, 640], [390, 844], [768, 1024], [1280, 800]]) {
      await page.setViewportSize({ width, height });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} at ${width}px`).toBe(true);
      const small = await page.locator(".cr").evaluate((e) => [...e.querySelectorAll("button, .mf-btn, .mf-input, .mf-picks label, .cr-options label")].filter((b) => { const r = b.getBoundingClientRect(); return r.width && (r.height < 44 || r.width < 44); }).map((b) => b.textContent));
      expect(small, `small targets at ${width}px`).toEqual([]);
      await expect(page.getByRole("button", { name: at === 4 ? "Publish gathering" : "Continue" })).toBeVisible();
      if (width <= 760) await expect(page.getByRole("button", { name: at === 4 ? "Publish gathering" : "Continue" })).toBeInViewport({ ratio: 1 });
      await expect(page.locator(".cr .mf-btn:not(.mf-btn--quiet):visible")).toHaveCount(1);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/cr${at}-${theme}-${width}.png`, fullPage: true });
    }
    await expectAccessible(page);
  }
});

// ---------------------------------------------------------------------------
// Host studio: what's waiting, the guest list, calling it off, the door
// ---------------------------------------------------------------------------
const supper = { ...event, id: "mine-1", title: "Terrace supper", host: "guest-1", capacity: 5, priceInr: 300, questions: ["Anything you don't eat?"], photo: "/images/landing/tiffin.webp" };
const guest = (id: string, guestName: string, more: Record<string, unknown> = {}) => ({ id, eventId: "mine-1", user: `u-${id}`, guestName, status: "approved", seats: 1, checkedIn: false, token: "", note: "", passHashes: [], ...more });
const supperGuests = [
  guest("a", "Aanya Rao", { status: "pending", note: "I make a decent dal.", guestBio: "Architect who cooks.", guestAttended: 3, answers: ["No peanuts"] }),
  guest("b", "Dev Iyer", { status: "pending", seats: 2, note: "My flatmate too." }),
  guest("b1", "Riya Sen", { status: "pending", seats: 0, companionOf: "b" }),
  guest("c", "Kabir Shah", { payment: { status: "received", amount: 300, method: "cash" } }),
  guest("d", "Zoya Ali", { payment: { status: "pay-at-venue", amount: 300 } }),
  guest("e", "Farhan Qureshi", { payment: { status: "due", amount: 300, online: 300, dueAt: "2098-12-31T12:30:00Z" } }),
  guest("f", "Meera Nair", { status: "waitlisted" }),
  guest("g", "Ishaan Bose", { status: "cancelled", payment: { status: "refund_due", amount: 300, method: "cash" } }),
];

test("a gathering can be any size, with common sizes to pick from", async ({ page }) => {
  await mockLiveBackend(page, true, true, { drafts: [{ id: "d1", data: wholePlan, updatedAt: "2026-12-20T10:00:00Z" }] });
  await page.goto("/create?draft=d1");
  await page.getByRole("button", { name: /Group and price/ }).click();
  const size = page.getByLabel("Group size");
  const sizes = page.getByRole("group", { name: "Common sizes" });
  await expect(sizes.getByRole("button")).toHaveText(["10", "20", "30", "40", "50", "100"]);
  await sizes.getByRole("button", { name: "50", exact: true }).click();
  await expect(size).toHaveValue("50");
  await expect(sizes.getByRole("button", { name: "50", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("You and 49 guests.")).toBeVisible();
  await page.getByRole("button", { name: "One more" }).click();
  await expect(size).toHaveValue("51");
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `at ${width}px`).toBe(true);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/size-${width}.png` });
  }
  await expectAccessible(page);
  await size.fill("1");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("Enter a whole number, 2 or more.")).toBeVisible();
  await size.fill("500");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(size).toHaveCount(0);
});

test("a big gathering shows a bar of places taken, and its guest list can be searched", async ({ page }) => {
  const crowd = Array.from({ length: 120 }, (_, i) => guest(`p${i}`, i === 77 ? "Zoya Ali" : `Guest Number${i}`, {}));
  await mockLiveBackend(page, true, true, { extraEvents: [{ ...supper, capacity: 201 }], requests: crowd });
  await page.goto("/host?event=mine-1");
  await expect(page.getByText("120 of 200 places taken")).toBeVisible();
  const [bar, fill] = [(await page.locator(".seat-bar").boundingBox())!, (await page.locator(".seat-bar i").boundingBox())!];
  expect(fill.width / bar.width).toBeCloseTo(0.6, 1);
  if (process.env.SHOTS) for (const width of [390, 1440]) { await page.setViewportSize({ width, height: 900 }); await page.screenshot({ path: `${process.env.SHOTS}/list-${width}.png` }); }
  await page.getByLabel("Find a guest").fill("zoya");
  await expect(page.locator(".hm-people > li")).toHaveCount(1);
  await page.getByLabel("Find a guest").fill("nobody");
  await expect(page.getByText("Nobody called “nobody” has a place.")).toBeVisible();
  await expectAccessible(page);
});

test("Host studio starts with what's waiting, and a host answers people one by one", async ({ page }) => {
  sent.decided = [];
  await mockLiveBackend(page, true, true, { extraEvents: [supper], requests: supperGuests });
  await page.goto("/host/");
  await page.getByRole("link", { name: /2 people want to join, 1 refund to send/ }).click();
  await expect(page.getByRole("heading", { name: "2 people want to join" })).toBeVisible();
  const aanya = page.locator(".hm-asking > li", { hasText: "Aanya Rao" });
  await expect(aanya).toContainText("No peanuts");
  // Dev is bringing someone and only one place is left, so the host hears what a yes does first.
  const dev = page.locator(".hm-asking > li", { hasText: "Dev Iyer" });
  await expect(dev).toContainText("New to Mehfil, bringing Riya Sen");
  await expect(dev).toContainText("There aren't two places left, so a yes puts Dev on the waitlist.");
  await dev.getByRole("button", { name: "Say yes to Dev Iyer" }).click();
  await expect(page.getByText("It's full, so Dev is on the waitlist.")).toBeVisible();
  await expect(page.locator(".hm")).toBeFocused();
  await aanya.getByRole("button", { name: "Say no to Aanya Rao" }).click();
  await expect(aanya).toContainText("can't ask to join this one again");
  await aanya.getByRole("button", { name: "Go back" }).click();
  await aanya.getByRole("button", { name: "Say yes to Aanya Rao" }).click();
  await expect(page.getByText("Aanya is in.")).toBeVisible();
  await expect(page.locator(".hm-places")).toHaveText("Full");
  expect(sent.decided).toEqual([{ requestId: "b", status: "approved" }, { requestId: "a", status: "approved" }]);
});

test("removing someone and cancelling both say what happens to people and money first", async ({ page }) => {
  sent.decided = []; sent.calledOff = undefined; sent.settled = undefined;
  await mockLiveBackend(page, true, true, { extraEvents: [supper], requests: supperGuests });
  await page.goto("/host?event=mine-1");
  await page.getByRole("button", { name: "Remove Kabir Shah" }).click();
  await expect(page.getByText(/You'll need to give back the ₹300 they paid you\./)).toBeVisible();
  await page.getByRole("button", { name: "Keep them" }).click();
  await expect(page.getByRole("button", { name: "Remove Kabir Shah" })).toBeFocused();
  // Refused by the server: in our words, and nothing changes.
  await page.route("**/requests/d/status/", (route) => route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ success: false, error: "Invalid reservation transition" }) }));
  await page.getByRole("button", { name: "Remove Zoya Ali" }).click();
  await page.getByRole("button", { name: "Remove Zoya", exact: true }).click();
  await expect(page.getByText("Their request has changed since you opened this page. Have another look.")).toBeVisible();
  await page.getByRole("button", { name: "Keep them" }).click();

  await page.getByRole("button", { name: "Cancel gathering" }).click();
  await expect(page.getByText(/You'll need to give back ₹300 that was paid to you in person\. This can't be undone\./)).toBeVisible();
  expect(sent.calledOff).toBeUndefined();
  await page.getByRole("button", { name: "Yes, cancel it" }).click();
  await expect(page.getByText("You cancelled this gathering.")).toBeVisible();
  expect(sent.calledOff).toBe("mine-1");
  // Kabir paid in person, so his refund is the host's to send and mark.
  await page.getByRole("button", { name: "Mark refunded: Kabir" }).click();
  await page.getByRole("button", { name: "Yes, I've sent it" }).click();
  await expect(page.getByText("Marked Kabir's refund as sent.")).toBeVisible();
  expect(sent.settled).toEqual({ requestId: "c", action: "refunded" });
  await expect(page.getByRole("button", { name: "Edit" })).toHaveCount(0);
});

test("drafts that don't load say so, and a gathering that isn't theirs isn't shown", async ({ page }) => {
  await mockLiveBackend(page, true, true);
  let down = true;
  await page.route("**/api/v1/host/drafts/", (route) => down ? route.fulfill(failing) : route.fallback());
  await page.goto("/host/");
  await expect(page.getByText("Your drafts didn't load. They're still saved.")).toBeVisible();
  await expect(page.getByText("Nothing coming up")).toBeVisible();
  down = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Your drafts didn't load.")).toHaveCount(0);
  await page.goto(`/host?event=${event.id}`);
  await expect(page.getByRole("heading", { name: "Gathering not found" })).toBeVisible();
  await expectAccessible(page);
});

test("the door says when it opens, takes a code however it's typed, and shows what a guest owes", async ({ page }) => {
  await page.clock.install({ time: new Date(`${event.date}T15:00:00+05:30`) });
  sent.checkIns = [];
  await mockLiveBackend(page, true, true, { extraEvents: [supper], requests: supperGuests.map((r) => r.id === "d" ? { ...r, ticketCode: "MF-AB12CD34EF" } : r) });
  await page.goto("/host/");
  await page.getByRole("button", { name: "Door check-in" }).click();
  await expect(page.getByText("Check-in opens at 4 pm.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Scan a pass" })).toHaveCount(0);
  await page.clock.setFixedTime(new Date(`${event.date}T17:45:00+05:30`));
  await page.reload();
  const code = page.getByLabel("Or type their entry code");
  await code.fill("mf-0000");
  await page.getByRole("button", { name: "Check in", exact: true }).click();
  await expect(page.locator(".dr-result")).toContainText("That pass isn't for this gathering");
  await expect(code).toHaveValue("mf-0000");
  await code.fill("mf-ab12 cd34ef");
  await page.getByRole("button", { name: "Check in", exact: true }).click();
  const result = page.locator(".dr-result");
  await expect(result).toContainText("Zoya Ali is checked in");
  await expect(result).toBeFocused();
  await result.getByRole("button", { name: "Mark Zoya paid" }).click();
  await result.getByRole("button", { name: "Yes, they paid" }).click();
  await expect(result).toContainText("Paid you ₹300");
  expect(sent.checkIns).toEqual([{ eventId: "mine-1", qrToken: "MF-0000" }, { eventId: "mine-1", qrToken: "MF-AB12CD34EF" }]);
  // Everyone stays where they were in the list.
  await expect(page.locator(".dr-guests h3")).toHaveText(["Farhan Qureshi", "Kabir Shah", "Zoya Ali"]);
});

test("when the camera can't open, the door says what to do instead", async ({ page }) => {
  await page.clock.install({ time: new Date(`${event.date}T17:45:00+05:30`) });
  await page.addInitScript(() => { Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: () => Promise.reject(new Error("denied")) } }); });
  await mockLiveBackend(page, true, true, { extraEvents: [supper], requests: supperGuests });
  await page.goto("/events/#view=checkin&event=mine-1");
  await page.getByRole("button", { name: "Scan a pass" }).click();
  await expect(page.locator(".dr-result")).toContainText("The camera didn't open.");
  await expect(page.getByRole("button", { name: "Scan next pass" })).toBeVisible();
});

const hostScreens: Array<[string, string, MockOptions, string | null, string]> = [
  ["overview", "/host/", { extraEvents: [supper, { ...supper, id: "p1", title: VERY_LONG.slice(0, 90), date: "2000-01-01" }], requests: supperGuests, drafts: [{ id: "d1", data: { title: VERY_LONG.slice(0, 90) }, updatedAt: "2026-12-20T10:00:00Z" }] }, null, "Host studio"],
  ["guests", "/host?event=mine-1", { extraEvents: [supper], requests: supperGuests }, null, "Terrace supper"],
  ["long names", "/host?event=mine-1", { extraEvents: [{ ...supper, title: VERY_LONG.slice(0, 90), photo: "" }], requests: supperGuests.map((r) => ({ ...r, guestName: "Venkatanarasimharajuvaripeta Subrahmanyam" })) }, null, VERY_LONG.slice(0, 90)],
  ["the day", "/host/", { extraEvents: [supper], requests: supperGuests }, "15:00", "Host studio"],
  ["door", "/events/#view=checkin&event=mine-1", { extraEvents: [supper], requests: supperGuests }, "17:45", "0 of 3 here"],
  ["door before", "/events/#view=checkin&event=mine-1", { extraEvents: [supper], requests: supperGuests }, "10:00", "3 coming"],
];
for (const [name, path, options, clock, heading] of hostScreens) test(`Host studio fits every screen, light and dark: ${name}`, async ({ page }) => {
  test.setTimeout(60_000);
  if (clock) await page.clock.install({ time: new Date(`${event.date}T${clock}:00+05:30`) });
  await mockLiveBackend(page, true, true, options);
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
  if (name === "door") { await page.getByRole("button", { name: "Check in Zoya Ali" }).click(); await expect(page.locator(".dr-result")).toBeVisible(); }
  if (name === "guests") await page.getByRole("button", { name: "Cancel gathering" }).click();
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => { document.querySelector(".live-shell")!.setAttribute("data-theme", t); }, theme);
    for (const [width, height] of [[320, 568], [360, 640], [390, 844], [768, 1024], [1280, 800]]) {
      await page.setViewportSize({ width, height });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} at ${width}px`).toBe(true);
      const small = await page.locator(".hd, .hm-page, .dr").first().evaluate((e) => [...e.querySelectorAll("button, .mf-btn, .mf-input, summary")].filter((b) => { const r = b.getBoundingClientRect(); return r.width && (r.height < 44 || r.width < 44); }).map((b) => b.textContent));
      expect(small, `small targets at ${width}px`).toEqual([]);
      await expect(page.locator("main .mf-btn:not(.mf-btn--quiet, .mf-btn--strong, .mf-btn--danger):visible"), "one orange button").toHaveCount(name === "door before" ? 0 : 1);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/hs-${name.replace(/\W+/g, "-")}-${theme}-${width}.png`, fullPage: true });
    }
    await expectAccessible(page);
  }
});

test("the share dialog makes a card in both sizes and fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await mockLiveBackend(page, true, true, { extraEvents: [supper] });
  await page.goto("/host?event=mine-1");
  await page.getByRole("button", { name: "Share to story or status" }).click();
  const dialog = page.getByRole("dialog", { name: "Share your gathering" });
  await expect(dialog.getByRole("img", { name: /I'm hosting Terrace supper/ })).toBeVisible();
  for (const [width, height] of [[1440, 900], [360, 640]]) {
    await page.setViewportSize({ width, height });
    // Once it has slid in, give or take a scrollbar.
    await expect.poll(async () => { const b = (await dialog.boundingBox())!; return Math.max(Math.abs(width - 2 * b.x - b.width), Math.abs(height - 2 * b.y - b.height)); }, `in the middle at ${width}px`).toBeLessThan(20);
  }
  await dialog.getByRole("radio", { name: "Post" }).check();
  await expect(dialog.locator(".sc-preview")).toHaveAttribute("data-format", "post");
  await expect(dialog.getByRole("img", { name: /I'm hosting Terrace supper/ })).toBeVisible();
  await expectAccessible(page);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/hs-share-360.png` });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Share to story or status" })).toBeFocused();
});

test("a gathering without a photo gets a real one that fits, and says it's an example", async ({ page }) => {
  const many = ["Games", "Food", "Outdoors", "Sports", "Creative", "Music", "Tech", "Books", "Film", "Wellness", "Social", "Learning", "Volunteering", "Other"].map((category) => ({ ...event, id: `c-${category}`, title: `${category} evening`, category }));
  await mockLiveBackend(page, true, true, { extraEvents: [...many, { ...event, id: "chess", title: "Rapid chess", category: "Games" }, { ...event, id: "gone", title: "Lost photo", category: "Food", photo: "/images/not-there.webp" }] });
  await page.goto("/events");
  const photo = (title: string) => page.getByRole("link", { name: new RegExp(title) }).locator(".mf-cover-photo");
  await expect(photo("Rapid chess")).toHaveAttribute("src", "/images/chess-small.webp");
  for (const card of await page.locator(".mf-card").all()) await card.scrollIntoViewIfNeeded();
  await expect(photo("Lost photo")).toHaveAttribute("src", "/images/food-small.webp");
  await expect.poll(() => page.locator(".mf-cover-photo").evaluateAll((all) => (all as HTMLImageElement[]).every((i) => i.complete && i.naturalWidth > 0))).toBe(true);
  await expect(page.locator(".mf-cover-type")).toHaveCount(0);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ph-feed.png`, fullPage: true });
  await page.getByRole("link", { name: /Rapid chess/ }).click();
  await expect(page.getByText("The host hasn't added a photo, so this one is just an example.")).toBeVisible();
  await expect(page.locator(".ev-photo .mf-cover-photo")).toHaveAttribute("src", "/images/chess.webp");
  await expect.poll(() => page.locator(".ev-photo .mf-cover-photo").evaluate((i) => (i as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0); // Opened from far down the list, it starts at the top.
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ph-event.png` });
});

test("if no photo can load at all, the cover is the category in type", async ({ page }) => {
  await mockLiveBackend(page, true, true);
  await page.route("**/images/**", (route) => route.abort());
  await page.goto("/events");
  await expect(page.locator(".mf-card .mf-cover-type").first()).toHaveText("Games");
});

for (const [name, path] of [["plans", "/my-gatherings"], ["pass", "/events/#view=pass&event=nope"], ["feed", "/events?q=zzzz"], ["host", "/host/"]] as const) test(`an empty screen has a real photo and fits every size: ${name}`, async ({ page }) => {
  await mockLiveBackend(page, true, true, name === "host" ? { extraEvents: [{ ...event, id: "p1", host: "guest-1", date: "2000-01-01" }] } : {});
  await page.goto(path);
  if (name === "feed") await page.getByLabel("Search gatherings").fill("zzzz");
  await expect.poll(() => page.locator(".empty-photo").evaluate((i) => (i as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => { document.querySelector(".live-shell")!.setAttribute("data-theme", t); }, theme);
    for (const [width, height] of [[320, 568], [390, 844], [768, 1024], [1280, 800]]) {
      await page.setViewportSize({ width, height });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} at ${width}px`).toBe(true);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ph-${name}-${theme}-${width}.png` });
    }
    await expectAccessible(page);
  }
});

for (const [name, path, right] of [
  ["landing", "/", ".land-strip"], ["my gatherings", "/my-gatherings", ".mg-row"], ["gathering", `/events/#view=event&event=${event.id}`, ".ev-act"],
  ["ticket", `/events/#view=pass&event=${event.id}`, ".tk-more"], ["profile", "/signin", ".pf-form"], ["new gathering", "/create?draft=d1", ".cr-preview"],
  ["policy", "/legal/terms", ".pg--policy nav"], ["report", "/grievance", ".pg-form"], ["not found", "/nope", ".sf"],
] as const) test(`large screens are filled from the logo to the menu: ${name}`, async ({ page }) => {
  const out = ["landing", "policy", "report", "not found"].includes(name);
  await mockLiveBackend(page, !out, true, { requests: [{ ...confirmedPass, ticketCode: "MF-3FA9C2" }], drafts: [{ id: "d1", data: wholePlan, updatedAt: "2026-12-20T10:00:00Z" }] });
  await page.goto(path);
  await expect(page.locator(right).first()).toBeVisible();
  for (const width of [1200, 1400, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 });
    const at = await page.evaluate((selector) => {
      const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      return { logo: box("header a").left, heading: box("main").left + parseFloat(getComputedStyle(document.querySelector("main")!).paddingLeft), right: box(selector).right, sideways: document.documentElement.scrollWidth - innerWidth };
    }, right);
    expect(at.logo, `logo at ${width}px`).toBeLessThan(70);
    if (name !== "landing") expect(Math.abs(at.heading - at.logo), `page starts under the logo at ${width}px`).toBeLessThan(8);
    expect(at.right, `reaches the right side at ${width}px`).toBeGreaterThan(width - 90);
    expect(at.sideways, `no sideways scroll at ${width}px`).toBeLessThanOrEqual(0);
  }
});

test("gathering cards stay small on large screens, and the landing page starts with full rows", async ({ page }) => {
  const many = Array.from({ length: 24 }, (_, i) => ({ ...event, id: `m${i}`, title: `Evening ${i}` }));
  await mockLiveBackend(page, false, false, { extraEvents: many });
  for (const path of ["/", "/events"]) {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto(path);
    await expect(page.locator(".mf-card").first()).toBeVisible();
    for (const width of [1200, 1366, 1536, 1920, 2560]) {
      await page.setViewportSize({ width, height: 900 });
      const card = (await page.locator(".mf-card").first().boundingBox())!;
      expect(card.width, `${path} card at ${width}px`).toBeGreaterThan(225);
      expect(card.width, `${path} card at ${width}px`).toBeLessThan(310);
      if (path === "/") await expect.poll(() => page.locator(".disc .mf-grid").evaluate((grid) => grid.children.length / getComputedStyle(grid).gridTemplateColumns.split(" ").length), `rows at ${width}px`).toBe(2);
    }
  }
});

test("on wide screens Discover's filters sit beside the gatherings, and stay in reach", async ({ page }) => {
  test.setTimeout(60_000);
  const many = Array.from({ length: 16 }, (_, i) => ({ ...event, id: `m${i}`, title: `Evening ${i}`, category: i % 2 ? "Food" : "Music" }));
  await mockLiveBackend(page, true, true, { extraEvents: many });
  await page.setViewportSize({ width: 1830, height: 960 });
  await page.goto("/events");
  await expect(page.locator(".mf-card")).toHaveCount(17);
  const box = async (selector: string) => (await page.locator(selector).first().boundingBox())!;
  const [filters, cards, logo] = [await box(".disc-chips"), await box(".mf-grid"), await box(".live-home")];
  expect(filters.x + filters.width).toBeLessThan(cards.x);
  expect(cards.x + cards.width).toBeGreaterThan(1700); // Out to the edge, not a narrow column in the middle.
  expect(Math.abs(filters.x - logo.x)).toBeLessThan(8);
  await page.locator(".mf-card").last().scrollIntoViewIfNeeded();
  await page.getByRole("group", { name: "Category" }).getByRole("button", { name: "Food" }).click();
  await expect(page.locator(".mf-card")).toHaveCount(8);
  await expect(page.locator(".disc-count")).toBeInViewport();
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await expect(page.getByRole("button", { name: "Today", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Any day" }).click();
  await expect(page.getByRole("button", { name: "Today", exact: true })).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: "Everything" }).click();
  await expect(page.locator(".mf-card")).toHaveCount(17);
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => { document.querySelector(".live-shell")!.setAttribute("data-theme", t); scrollTo({ top: 0, behavior: "instant" }); }, theme);
    for (const [width, height] of [[320, 568], [390, 844], [768, 1024], [999, 768], [1000, 700], [1280, 720], [1830, 960], [2560, 1300]]) {
      await page.setViewportSize({ width, height });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `at ${width}px`).toBe(true);
      await expect(page.getByRole("button", { name: "Any day" })).toBeVisible({ visible: width >= 1000 });
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/dv-${theme}-${width}.png` });
    }
    await expectAccessible(page);
  }
});

test("the logo, app icons and browser tab icon all load", async ({ page, request }) => {
  await mockLiveBackend(page, false, false);
  await page.goto("/");
  const logo = page.getByRole("banner").getByRole("img", { name: "Mehfil" });
  await expect(logo).toBeVisible();
  const box = (await logo.boundingBox())!;
  expect(box.width / box.height).toBeCloseTo(584 / 159, 1);
  const { icons } = await (await request.get("/manifest.webmanifest")).json();
  const links = await page.locator('link[rel~="icon"], link[rel="apple-touch-icon"]').evaluateAll((all) => all.map((l) => l.getAttribute("href")!));
  expect(links.length).toBeGreaterThan(1);
  for (const src of [...icons.map((i: { src: string }) => i.src), ...links, "/favicon.ico", "/icons/chairs-badge-96.png", "/icons/logo-email.png"]) {
    expect((await request.get(src)).status(), src).toBe(200);
  }
});

test("things arrive on the landing page as you reach them, and nothing stays hidden", async ({ page }) => {
  await mockLiveBackend(page, false, false);
  await page.goto("/");
  const name = page.locator(".sf-name");
  await expect(name).toHaveAttribute("data-arrive", "wait");
  await expect(page.getByRole("heading", { level: 1, name: "Carrom on a terrace. One seat left." })).toBeVisible();
  for (const part of await page.locator("[data-arrive]").all()) {
    await part.scrollIntoViewIfNeeded();
    await expect(part).toHaveAttribute("data-arrive", "in");
  }
  await expectAccessible(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test("with less motion asked for, or without scripts, everything is simply there", async ({ browser }) => {
  for (const options of [{ reducedMotion: "reduce" }, { javaScriptEnabled: false }] as const) {
    const context = await browser.newContext({ ...options, baseURL: test.info().project.use.baseURL });
    const page = await context.newPage();
    if (!("javaScriptEnabled" in options)) await mockLiveBackend(page, false, false);
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator('[data-arrive="wait"]')).toHaveCount(0);
    if ("reducedMotion" in options) expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
    await context.close();
  }
});

test("the hero photos take turns without moving the page, and can be paused or picked", async ({ page }) => {
  await page.clock.install();
  await mockLiveBackend(page, false, false);
  for (const [width, shown] of [[320, 4], [390, 4], [1440, 5]]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const photos = page.getByRole("group", { name: "Example gatherings" }).getByRole("button");
    const below = () => page.locator("#land-soon").evaluate((e) => Math.round(e.getBoundingClientRect().top + scrollY));
    await expect(page.getByRole("button", { name: "Pause the photos" })).toBeVisible();
    const top = await below();
    for (let i = 1; i <= shown; i++) {
      await page.clock.runFor(3900);
      await expect(photos.nth(i % shown)).toHaveAttribute("aria-pressed", "true");
      expect(await below(), `${width}px, photo ${i}`).toBe(top);
    }
  }
  const sketch = page.getByRole("button", { name: "Picnic and sketching" });
  await page.getByRole("button", { name: "Pause the photos" }).click();
  await sketch.click();
  await expect(page.getByRole("heading", { level: 1, name: "Sketch badly in a park. Two spots." })).toBeVisible();
  await page.clock.runFor(20_000);
  await expect(sketch).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Play the photos" }).click();
  await page.clock.runFor(8100);
  await expect(sketch).toHaveAttribute("aria-pressed", "false");
});

test("a question opens and closes smoothly, also when tapped halfway", async ({ page }) => {
  await mockLiveBackend(page, false, false);
  await page.goto("/");
  const one = page.locator(".ask details").nth(4), reply = one.locator(".ask-reply");
  await one.scrollIntoViewIfNeeded();
  // Heights of the reply on every frame after a tap, optionally with a second tap on the way.
  const heights = (again = 0) => one.evaluate(async (box, again) => {
    const seen: number[] = [], start = performance.now(), summary = box.querySelector("summary")!, reply = box.querySelector<HTMLElement>(".ask-reply")!;
    summary.click();
    while (performance.now() - start < 800) {
      await new Promise(requestAnimationFrame);
      seen.push(Math.round(reply.getBoundingClientRect().height));
      if (again && performance.now() - start > again) { again = 0; summary.click(); }
    }
    return seen;
  }, again);
  const opening = await heights();
  const full = opening.at(-1)!;
  expect(full).toBeGreaterThan(60);
  expect(new Set(opening).size, "steps while opening").toBeGreaterThan(5);
  await expect(one).toHaveAttribute("open");
  expect(new Set(await heights()).size, "steps while closing").toBeGreaterThan(5);
  await expect(one).not.toHaveAttribute("open");
  await heights(60);
  await expect(one).not.toHaveAttribute("open");
  await one.locator("summary").press("Enter");
  await expect(reply).toHaveCSS("height", `${full}px`);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await one.locator("summary").click();
  await expect(one).not.toHaveAttribute("open");
});

test("the common questions open, and fit every screen", async ({ page }) => {
  await mockLiveBackend(page, false, false);
  await page.goto("/");
  const all = page.locator(".land-faq details");
  await expect(all).toHaveCount(8);
  for (const one of await all.all()) {
    await one.scrollIntoViewIfNeeded(); // Each one pops in when it's reached.
    if (await one.getAttribute("open") === null) await one.locator("summary").click();
  }
  await expect(page.getByText("but not the online payment fee")).toBeVisible();
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `no sideways scroll at ${width}px`).toBe(true);
  }
  await expectAccessible(page);
});

test("at the door the ticket notices the check-in by itself and its stub tears", async ({ page }) => {
  await page.clock.install({ time: new Date(`${event.date}T17:30:00+05:30`) });
  let checkedIn = false, asked = 0;
  await mockLiveBackend(page, true, true, { requests: [confirmedPass] });
  await page.route("**/api/v1/state/", (route) => { asked++; return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: {
    events: [event], requests: [{ ...confirmedPass, checkedIn }], notifications: [], following: [], blocked: [] } }) }); });
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto(`/events/#view=pass&event=${event.id}`);
  await expect(page.getByRole("img", { name: /Entry QR code/ })).toBeVisible();
  checkedIn = true;
  await page.clock.runFor(8500);
  await expect(page.getByText("Checked in. Enjoy the gathering!")).toBeVisible();
  await expect(page.getByRole("img", { name: /Entry QR code/ })).toHaveCount(0);
  const before = asked;
  await page.clock.runFor(30_000);
  expect(asked, "stops asking once checked in").toBe(before);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expectAccessible(page);
});

test("the ticket doesn't keep asking on other days", async ({ page }) => {
  await page.clock.install({ time: new Date("2098-12-30T17:30:00+05:30") });
  let asked = 0;
  await mockLiveBackend(page, true, true, { requests: [confirmedPass] });
  page.on("request", (r) => { if (r.url().includes("/api/v1/state")) asked++; });
  await page.goto(`/events/#view=pass&event=${event.id}`);
  await expect(page.getByRole("img", { name: /Entry QR code/ })).toBeVisible();
  const before = asked;
  await page.clock.runFor(30_000);
  expect(asked).toBe(before);
});

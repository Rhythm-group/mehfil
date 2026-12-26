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

type MockOptions = { people?: Record<string, Record<string, any>>; blocked?: Array<{ id: string; name: string }>; requests?: Array<Record<string, unknown>>; email?: { verified: boolean }; notifications?: Array<Record<string, unknown>>; feedPageSize?: number; extraEvents?: Array<Record<string, unknown>>; drafts?: Array<Record<string, unknown>>; verificationAvailable?: boolean; messages?: Array<Record<string, unknown>>; members?: Array<Record<string, unknown>>; failFirstSend?: boolean; profileName?: string; hostUpi?: string };
const FRIEND_TOKEN = "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678";
const sent: { edited?: Record<string, any>; deleted?: Record<string, unknown>; claimed?: boolean; droppedFriend?: boolean; personReport?: Record<string, unknown>; avatarUploads?: number; cancelled?: string; checkIns?: Array<Record<string, unknown>>; rsvp?: Record<string, unknown>; created?: Record<string, unknown>; markedRead?: boolean; verificationRequests?: number; emailPrefs?: Record<string, boolean>; upiId?: string; paid?: Record<string, unknown>; settled?: Record<string, unknown> } = {};

async function mockLiveBackend(page: Page, signedIn: boolean, approvedHost = false, options: MockOptions = {}) {
  let profile = {
    id: "guest-1", phone: "+919000000001", name: approvedHost ? "Mira" : "New member",
    email: approvedHost ? "mira@example.com" : "", dob: approvedHost ? "1990-01-01" : undefined as string | undefined,
    verified: true, hostVerified: approvedHost,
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
  let hostUpi = options.hostUpi || "";
  if (signedIn) {
    await page.addInitScript(() => {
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
    if (pathname === "/api/v1/host/payment") {
      if (method === "PUT") { hostUpi = JSON.parse(route.request().postData() || "{}").upiId; sent.upiId = hostUpi; }
      return reply({ upiId: hostUpi });
    }
    const markPaid = /^\/api\/v1\/events\/([^/]+)\/payment$/.exec(pathname);
    if (markPaid && method === "POST") {
      sent.paid = { eventId: markPaid[1], ...JSON.parse(route.request().postData() || "{}") };
      // A released place (paid at the deadline) comes back, as it would when it's still free.
      requests = requests.map((r) => r.eventId === markPaid[1] && r.user === "guest-1" ? { ...r, status: "approved", payment: { ...r.payment, status: "sent", ref: sent.paid?.ref } } : r);
      return reply({ payment: requests.find((r) => r.eventId === markPaid[1] && r.user === "guest-1")?.payment, placeKept: true });
    }
    const settle = /^\/api\/v1\/requests\/([^/]+)\/payment$/.exec(pathname);
    if (settle && method === "POST") {
      const { action } = JSON.parse(route.request().postData() || "{}");
      sent.settled = { requestId: settle[1], action };
      const next = { received: "received", not_received: "due", refunded: "refunded" }[action as string];
      requests = requests.map((r) => r.id === settle[1] ? { ...r, payment: { ...r.payment, status: next } } : r);
      return reply({ payment: requests.find((r) => r.id === settle[1])?.payment });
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
        const message = { id: `message-${messages.length + 1}`, eventId, user: "guest-1", text, senderName: profile.name, createdAt: now, updatedAt: now };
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
    if (pathname === `/api/v1/events/${event.id}/reviews` && method === "GET") return reply([]);
    return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ success: false, error: "Missing mock route" }) });
  });
}

async function expectAccessible(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }))).toEqual([]);
}

test("visitors land on a page that shows what Mehfil is, and signed-in people skip it", async ({ page }) => {
  await mockLiveBackend(page, false);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: /people nearby/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Join Mehfil" }).first()).toHaveAttribute("href", "/signin/");
  await page.getByRole("button", { name: "Carrom" }).click();
  await expect(page.getByRole("heading", { name: "Carrom on the terrace" })).toBeVisible();
  await page.getByRole("button", { name: "Count me in" }).click();
  await expect(page.getByRole("status")).toContainText("A practice run");
  await expectAccessible(page);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await mockLiveBackend(page, true);
  await page.goto("/");
  // The first visit to /events compiles it in the dev server.
  await expect(page).toHaveURL(/\/events\/?$/, { timeout: 20000 });
});

test("live discovery filters and a direct gathering link keep the user oriented", async ({ page }) => {
  await mockLiveBackend(page, false);
  await page.goto("/events");
  await expect(page.getByRole("heading", { name: "Find your next gathering." })).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: "test-results/live-discovery.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.screenshot({ path: "test-results/live-discovery-mobile.png", fullPage: true });
  await page.getByLabel("Search gatherings").fill("music");
  await expect(page.getByRole("heading", { name: "No gatherings match yet." })).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await page.getByRole("link", { name: /A small board game evening/ }).click();
  await expect(page.getByRole("heading", { name: event.title })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in to join" })).toBeVisible();
  await expectAccessible(page);
});

test("Live routes, invite join, sign-in return, and theme choice work", async ({ page }) => {
  await mockLiveBackend(page, false);
  await page.goto("/events");
  await expect(page.getByRole("heading", { name: "Find your next gathering." })).toBeVisible();
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(page.locator(".live-shell")).toHaveAttribute("data-theme", "dark");
  await expectAccessible(page);
  await page.getByRole("button", { name: "Games", exact: true }).click();
  await expect(page.getByRole("link", { name: /A small board game evening/ })).toBeVisible();
  await page.goto(`/r/${event.id}?join=1`);
  await expect(page.getByText("You were invited to this meetup.", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in to join" })).toBeVisible();
  await page.getByRole("button", { name: "Sign in to join" }).click();
  await expect(page).toHaveURL(new RegExp(`/signin/?\\?next=.*${event.id}`));
  await expect(page.getByText("Next: return to your gathering.")).toBeVisible();
  await page.goto("/signin?next=%2Fcreate");
  await expect(page.getByText("Next: host a meetup.")).toBeVisible();
  await expect(page.locator(".live-shell")).toHaveAttribute("data-theme", "dark");
});

test("a visitor can submit a grievance without signing in", async ({ page }) => {
  await page.route("**/api/v1/grievances/", (route) => route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ success: true, data: { id: "report-ref-123", received: true } }) }));
  await page.goto("/grievance");
  await page.getByLabel("Your name").fill("Aman");
  await page.getByLabel("Email for follow-up").fill("aman@example.com");
  await page.getByLabel("What happened?").fill("Please remove a post that includes my personal details.");
  await page.getByRole("button", { name: "Submit report" }).click();
  await expect(page.getByText("Reference: report-ref-123")).toBeVisible();
  await expectAccessible(page);
});

test("live guest returns from profile setup to the gathering and receives a confirmed place", async ({ page }) => {
  await mockLiveBackend(page, true);
  await page.goto(`/#view=event&event=${event.id}`);
  await page.getByRole("button", { name: "Complete profile" }).click();
  await expect(page.getByText("Next: return to your gathering.")).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill("Aanya");
  await page.getByLabel("Email", { exact: true }).fill("aanya@example.com");
  await page.getByLabel("Date of birth").fill("2000-01-01");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("heading", { name: event.title })).toBeVisible();
  await page.getByRole("button", { name: "Request a place" }).click();
  await expect(page.getByText("Your status: Confirmed.")).toBeVisible();
  const calendar = new URL(await page.getByRole("link", { name: /Google Calendar/ }).getAttribute("href") || "");
  expect(calendar.searchParams.get("dates")).toBe("20990101T123000Z/20990101T143000Z"); // 18:00–20:00 IST
  await page.getByText("Report a safety concern").click();
  await page.getByLabel("What happened?").fill("The venue information needs review.");
  await page.getByRole("button", { name: "Submit report" }).click();
  await expect(page.getByText("Report submitted.")).toBeVisible();
  await page.getByRole("link", { name: /My gatherings/ }).click();
  await expect(page.getByText("Confirmed", { exact: true })).toBeVisible();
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
  await expect(page.getByRole("heading", { name: "Host on Mehfil" })).toBeVisible();
  await page.getByRole("button", { name: "Complete profile" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Aanya");
  await page.getByLabel("Email", { exact: true }).fill("aanya@example.com");
  await page.getByLabel("Date of birth").fill("2000-01-01");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("heading", { name: "Verify your identity to host" })).toBeVisible();
  await expect(page.getByText("Mehfil never stores your full Aadhaar number")).toBeVisible();
  await expectAccessible(page);
  const verify = page.getByRole("button", { name: "Verify with DigiLocker" });
  await expect(verify).toBeDisabled(); // Consent comes first.
  await page.getByLabel(/I agree to share my Aadhaar details/).check();
  await verify.click();
  await expect(page.getByText("Identity verified. You can host gatherings now.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Host studio" })).toBeVisible();
  await expect(page.getByText("Verified · Aadhaar XXXX XXXX 1234")).toBeVisible();
  expect(new URL(page.url()).search).toBe(""); // The result flag is removed from the address bar.
});

test("verification shows a clear message while DigiLocker isn't connected", async ({ page }) => {
  await mockLiveBackend(page, true, false, { verificationAvailable: false });
  await page.route("**/api/v1/users/me/", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { id: "guest-1", phone: "+919000000001", name: "Aanya", email: "a@example.com", dob: "2000-01-01", verified: true, hostVerified: false } }) }));
  await page.goto("/host/");
  await expect(page.getByText("Identity verification isn't available yet.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Verify with DigiLocker" })).toHaveCount(0);
});

test("a verified host publishes through the sectioned form, with inline checks and review", async ({ page }) => {
  await mockLiveBackend(page, true, true);
  await page.goto("/host/");
  await page.getByRole("button", { name: "+ Host a new gathering" }).click();
  await expect(page.getByRole("heading", { name: "Basics" })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("Add a title.")).toBeVisible(); // Inline error, next to the field.
  await expect(page.getByLabel("Title")).toBeFocused();
  await page.getByLabel("Title").fill("Neighbourhood chess evening");
  await page.getByLabel("Description").fill("Bring a chess board and meet neighbours.");
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "Schedule and venue" })).toBeVisible();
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
  await expect(page.getByText(/Pin set/)).toBeVisible();
  await expect(page.getByRole("link", { name: /check it in Google Maps/ })).toHaveAttribute("href", "https://www.google.com/maps/search/?api=1&query=18.507399,73.807648");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("Choose a city from the suggestions")).toBeVisible();
  await page.getByLabel("City").fill("pune");
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "Who can join" })).toBeVisible();
  await page.getByRole("checkbox", { name: /Guests may bring one friend/ }).check();
  await page.getByRole("button", { name: "+ Add a question" }).click();
  await page.getByLabel("Question 1", { exact: true }).fill("Have you played chess before?");
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "Guests and price" })).toBeVisible();
  await page.getByLabel(/Guests pay you by UPI/).check();
  await page.getByLabel("Price per guest (₹)").fill("200");
  // A priced gathering needs the host's UPI ID; a malformed one is caught next to the field.
  await page.getByLabel("Your UPI ID").fill("mira at okhdfc");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/Enter a UPI ID like yourname@okhdfc/)).toBeVisible();
  await page.getByLabel("Your UPI ID").fill("mira@okhdfc");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".live-pay-upi code")).toHaveText("mira@okhdfc");
  expect(sent.upiId).toBe("mira@okhdfc");
  await page.getByLabel("House rules").fill("Be kind to new players.");
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "Review and publish" })).toBeVisible();
  await expect(page.locator(".live-review")).toContainText("Kothrud, Pune");
  await expect(page.locator(".live-review")).toContainText("₹200 · paid to the host by UPI");
  await expectAccessible(page);
  await page.getByRole("button", { name: "Edit basics" }).click();
  await expect(page.getByLabel("Title")).toHaveValue("Neighbourhood chess evening");
  await page.getByRole("button", { name: /Review and publish/ }).click(); // Completed sections can be revisited from the step list.
  await page.getByRole("button", { name: "Publish gathering" }).click();

  await expect(page.getByRole("heading", { name: "Neighbourhood chess evening" })).toBeVisible();
  expect(sent.created).toMatchObject({ conditions: { friendsWelcome: true }, venuePoint: { latitude: 18.507399, longitude: 73.807648 }, priceInr: 200, questions: ["Have you played chess before?"], city: "Pune" });
  await page.getByRole("button", { name: "Manage guest list" }).click();
  await expect(page.getByRole("tab", { name: /Current/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("0 of 7 places taken")).toBeVisible();
});

test("Host studio separates current gatherings and drafts from history", async ({ page }) => {
  const past = { ...event, id: "past-1", title: "Last month's quiz night", date: "2000-01-01", host: "guest-1" };
  const upcoming = { ...event, id: "mine-1", title: "Sunday sketching", host: "guest-1" };
  await mockLiveBackend(page, true, true, { extraEvents: [past, upcoming], drafts: [{ id: "d1", data: { title: "Half-written walk" }, updatedAt: "2026-12-20T10:00:00Z" }] });
  await page.goto("/host/");
  await expect(page.getByRole("heading", { name: "Sunday sketching" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Half-written walk" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Last month's quiz night" })).toHaveCount(0);
  await expectAccessible(page);
  await page.getByRole("tab", { name: /Current/ }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: /History/ })).toBeFocused();
  await expect(page.getByRole("heading", { name: "Last month's quiz night" })).toBeVisible();
  await expect(page.getByText("Completed")).toBeVisible();
  await page.getByRole("button", { name: "Host again" }).click();
  await expect(page.getByRole("heading", { name: "Host a new gathering" })).toBeVisible();
  await page.getByRole("button", { name: /Basics/ }).click();
  await expect(page.getByLabel("Title")).toHaveValue("Last month's quiz night");
});

test("guests answer the host's questions and confirm eligibility for a priced gathering", async ({ page }) => {
  const priced = { ...event, id: "priced-1", title: "Students' coding circle", priceInr: 150, includes: "Snacks", meetingPoint: "Library gate", questions: ["What are you building?"], conditions: { studentsOnly: true } };
  await mockLiveBackend(page, true, true, { extraEvents: [priced] });
  await page.goto("/r/priced-1/");
  await expect(page.getByText("₹150 · paid to the host by UPI. Includes Snacks.")).toBeVisible();
  await expect(page.getByText(/you pay the host directly by UPI within 24 hours/)).toBeVisible();
  await expect(page.getByText("Library gate")).toBeVisible();
  await expect(page.getByText("Who it's for: Students")).toBeVisible();
  await page.getByLabel("What are you building?").fill("A bus-timing app");
  await page.getByLabel(/I confirm I'm a student/).check();
  await page.getByRole("button", { name: "Request a place" }).click();
  await expect(page.getByText("Your place is confirmed.")).toBeVisible();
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
  await expect(page.getByText("Your meetup is live.")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Manage guest list" })).toHaveCount(0);
  await page.getByRole("link", { name: "Manage it in Host studio →" }).click();
  await expect(page).toHaveURL(/\/host\?event=mine-1$/);
  const card = page.locator("#host-event-mine-1");
  await expect(card).toHaveAttribute("data-focused", "true");
  await expect(card.getByText("No requests yet. Share your invite link to get your first guests.")).toBeVisible();
  await expect(card.getByRole("heading", { name: "Sunday sketching" })).toBeFocused();

  // Opened from Host studio, the same page keeps Host selected and shows the host tools.
  await card.getByRole("button", { name: "View listing" }).click();
  await expect(nav.getByRole("link", { name: "Host" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", { name: "← Host studio" })).toBeVisible();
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
  await expect(page.locator(".live-members")).toContainText("Asha");
  await expect(page.locator(".live-members")).toContainText("Checked in");
  await expectAccessible(page);

  await page.getByLabel("Actions for message from You").click();
  await page.getByRole("button", { name: "Pin to top" }).click();
  await expect(page.getByRole("note", { name: "Pinned message" })).toContainText("We meet at the lake gate.");

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByLabel("Actions for message from Asha").click();
  await page.getByRole("button", { name: "Remove" }).click();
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

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByLabel("Actions for message from You").click();
  await page.getByRole("button", { name: "Delete" }).click();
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
  await page.evaluate((id) => { window.location.hash = `view=event&event=${id}`; }, event.id);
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
  await expect(page.getByText("Hosted by")).toContainText("Mira K.");
  await expect(page.getByText("ID verified with DigiLocker")).toBeVisible();
  await expect(page.getByText("Hosted 4 gatherings · ★ 4.8 (12)")).toBeVisible();
  await expectAccessible(page);
});

test("signing in shows where the code went, waits before resending, and allows changing the number", async ({ page }) => {
  await mockLiveBackend(page, false);
  let codesSent = 0;
  await page.route("https://mock.supabase.co/auth/v1/otp**", (route) => { codesSent++; return route.fulfill({ status: 200, contentType: "application/json", body: "{}" }); });
  await page.clock.install();
  await page.goto("/signin");
  await expect(page.getByRole("heading", { name: "Sign in or sign up" })).toBeVisible();
  await expect(page.getByText("New to Mehfil? It's the same steps")).toBeVisible();
  await page.getByLabel("Mobile number").fill("9876543210");
  await page.getByRole("button", { name: "Send code" }).click();
  await expect(page.getByText("Code sent to +91 98765 43210")).toBeVisible();
  await expect(page.getByLabel("Code from the text message")).toBeFocused();
  await expect(page.getByText(/ask for a new code in 0:60/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Resend code" })).toHaveCount(0);
  await page.clock.runFor(61_000);
  await page.getByRole("button", { name: "Resend code" }).click();
  await expect.poll(() => codesSent).toBe(2);
  await page.getByRole("button", { name: "Change number" }).click();
  await expect(page.getByLabel("Mobile number")).toHaveValue("9876543210");
  await expectAccessible(page);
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
  await page.getByRole("button", { name: "Send confirmation link" }).click();
  await expect(page.getByText("We sent a new link to mira@example.com.")).toBeVisible();
  expect(sent.verificationRequests).toBe(1);
  const reminders = page.getByRole("checkbox", { name: /Reminders/ });
  await expect(reminders).toBeChecked();
  await reminders.uncheck();
  await expect(page.getByText("Notification settings saved.")).toBeVisible();
  expect(sent.emailPrefs).toEqual({ reminders: false });
  await expect(page.getByRole("checkbox", { name: /Host alerts/ })).toBeVisible(); // Verified hosts only.
  await expectAccessible(page);
});

test("arriving from a confirmation link says so and tidies the address bar", async ({ page }) => {
  await mockLiveBackend(page, true, true, { email: { verified: true } });
  await page.goto("/signin/?email=confirmed");
  await expect(page.getByText("Your email is confirmed.")).toBeVisible();
  await expect(page).toHaveURL(/\/signin\/?$/);
  await expect(page.getByText("Email: mira@example.com is confirmed.")).toBeVisible();
  await page.goto("/signin/?email=link-expired");
  await expect(page.locator(".live-notice--error")).toContainText("That confirmation link has expired");
});

test("without an email service, the profile makes no email promises", async ({ page }) => {
  await mockLiveBackend(page, true, true);
  await page.goto("/signin");
  await expect(page.getByRole("heading", { name: "Your profile" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Notifications" })).toHaveCount(0);
  await expect(page.getByText("Notify me about")).toHaveCount(0);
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
  const card = page.getByRole("region", { name: event.title }).or(page.locator(".live-today"));
  await expect(card.first()).toContainText("Today · Starts in 2 h 30 min");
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
  await expect(page.getByText("1 of 3 guests arrived")).toBeVisible();
  await page.getByRole("button", { name: "Check in Aanya Rao" }).click();
  await expect(page.getByText("Aanya Rao checked in.")).toBeVisible();
  await expect(page.getByText("2 of 3 guests arrived")).toBeVisible();
  expect(sent.checkIns).toEqual([{ eventId: hosted.id, requestId: "g1" }]);

  // Offline: requests never reach the server (routed requests would otherwise still be answered).
  let offline = true;
  await page.route("**/api/v1/**", (route) => offline ? route.abort("internetdisconnected") : route.fallback());
  await context.setOffline(true);
  await page.getByRole("button", { name: "Check in Zoya Ali" }).click();
  await expect(page.getByText("Zoya Ali checked in. Saved on this phone")).toBeVisible();
  await expect(page.getByText("3 of 3 guests arrived")).toBeVisible();
  await expect(page.getByText("Arrived · not synced yet")).toBeVisible();
  await expect(page.getByText("1 check-in is saved on this phone")).toBeVisible();
  await page.getByLabel("Or type the entry code").fill("MF-999");
  await page.getByRole("button", { name: "Check in", exact: true }).click();
  await expect(page.getByText(/Without signal, passes can be checked only if this phone opened Mehfil/)).toBeVisible();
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
  await expect(page.getByText(/You're offline. Showing what's saved on this phone, updated/)).toBeVisible();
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
  await page.getByRole("link", { name: "Kabir S." }).click();
  await page.getByText("More", { exact: true }).click();
  await page.getByRole("button", { name: "Block Kabir S." }).click();
  await expect(page.locator(".live-notice")).toHaveText("You blocked Kabir S. They can't ask to join your gatherings and you won't see their messages. They aren't told.");
  await page.goto(`/events/#view=room&event=${event.id}`);
  await expect(page.getByRole("log").getByText("Hidden: you blocked this person")).toBeVisible();
  await expect(page.getByRole("log").getByText("Something unkind")).toHaveCount(0);
  await page.goto("/signin");
  await expect(page.getByRole("heading", { name: "People you've blocked" })).toBeVisible();
  await page.getByRole("button", { name: "Unblock" }).click();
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
  await page.getByRole("button", { name: "Save profile" }).click();
  expect(JSON.parse((await save).postData() || "{}")).toMatchObject({ bio: "Weekend cyclist, always up for board games.", interests: ["Games", "Outdoors", "Music", "Books", "Film"] });
  await expectAccessible(page);
});

test("hosts see who is asking to join, and can block them from the request", async ({ page }) => {
  const mine = { ...event, id: "mine-1", title: "Sunday sketching", host: "guest-1", questions: [] };
  await mockLiveBackend(page, true, true, { extraEvents: [mine], people: { "u7": { name: "Zoya A." } }, requests: [
    { id: "q1", eventId: "mine-1", user: "u7", status: "pending", note: "I'd love to join!", guestName: "Zoya Ali", guestBio: "Architect who sketches on weekends.", guestAttended: 3, checkedIn: false, token: "" },
  ] });
  await page.goto("/host?event=mine-1");
  const card = page.locator(".live-row", { hasText: "Zoya Ali" });
  await expect(card).toContainText("Attended 3 gatherings");
  await expect(card).toContainText("Architect who sketches on weekends.");
  await expect(card.getByRole("link", { name: "Zoya Ali" })).toHaveAttribute("href", "/u/u7");
  page.once("dialog", (d) => d.accept());
  await card.getByRole("button", { name: "Block" }).click();
  await expect(page.getByText("Zoya Ali is blocked. They aren't told.")).toBeVisible();
});

test("a guest brings a friend: the link goes to the friend, and an unaccepted +1 can be removed", async ({ page, context }) => {
  const friendly = { ...event, conditions: { friendsWelcome: true }, joinMode: "open" };
  await mockLiveBackend(page, true, true, { extraEvents: [], requests: [] });
  await page.route(`**/api/v1/events/${event.id}/`, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: friendly }) }));
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  sent.droppedFriend = false;
  await page.goto(`/r/${event.id}`);
  await page.getByRole("checkbox", { name: /Bring a friend \(\+1\)/ }).check();
  await page.getByRole("button", { name: "Reserve a place" }).click();
  await expect(page.getByText("Your place is confirmed. Now send your +1 their invite link.")).toBeVisible();
  expect(sent.rsvp).toMatchObject({ bringFriend: true });
  await expect(page.getByRole("heading", { name: "Your +1" })).toBeVisible();
  await page.getByRole("button", { name: "Send invite link" }).click();
  await expect(page.getByText("Invite link copied. Send it to your friend.")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(new RegExp(`/r/${event.id}\\?friend=${FRIEND_TOKEN}$`));
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Remove my +1" }).click();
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

test("a used or wrong +1 link says so plainly", async ({ page }) => {
  await mockLiveBackend(page, true, true);
  await page.goto(`/r/${event.id}?friend=${"f".repeat(40)}`);
  await expect(page.getByText("This +1 invite can't be used.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Request a place" })).toBeVisible();
});

test("hosts see parties on requests, and decide once for a guest and their friend", async ({ page }) => {
  const mine = { ...event, id: "mine-1", title: "Supper club", host: "guest-1", questions: [], conditions: { friendsWelcome: true } };
  await mockLiveBackend(page, true, true, { extraEvents: [mine], requests: [
    { id: "p1", eventId: "mine-1", user: "u1", status: "pending", note: "Can I bring Riya?", guestName: "Aanya Rao", seats: 2, checkedIn: false, token: "" },
    { id: "p2", eventId: "mine-1", user: "u2", status: "pending", note: "Coming as a friend", guestName: "Riya Sen", seats: 0, companionOf: "p1", checkedIn: false, token: "" },
    { id: "p3", eventId: "mine-1", user: "u3", status: "pending", note: "Hi", guestName: "Dev Iyer", seats: 2, checkedIn: false, token: "" },
  ] });
  await page.goto("/host?event=mine-1");
  const aanya = page.locator(".live-row", { hasText: "Aanya Rao" });
  await expect(aanya).toContainText("+1: Riya Sen");
  await expect(aanya.getByRole("button", { name: "Approve" })).toBeVisible();
  const riya = page.locator(".live-row", { hasText: "Riya Sen" }).filter({ hasText: "Aanya's +1" });
  await expect(riya).toBeVisible();
  await expect(riya.getByRole("button", { name: "Approve" })).toHaveCount(0);
  await expect(page.locator(".live-row", { hasText: "Dev Iyer" })).toContainText("+1 friend · invite not accepted yet");
});

test("a host edits a gathering people have joined: limits are explained, and guests are told about a new time and place", async ({ page }) => {
  const mine = { ...event, id: "mine-1", title: "Sunday sketching", host: "guest-1", address: "12 MG Road", capacity: 6, questions: [], conditions: { minAge: 0 } };
  await mockLiveBackend(page, true, true, { extraEvents: [mine], requests: [
    { id: "g1", eventId: "mine-1", user: "u1", status: "approved", guestName: "Aanya Rao", seats: 1, checkedIn: false, token: "" },
    { id: "g2", eventId: "mine-1", user: "u2", status: "approved", guestName: "Kabir Shah", seats: 1, checkedIn: false, token: "" },
  ] });
  sent.edited = undefined;
  await page.goto("/host?event=mine-1");
  await page.locator("#host-event-mine-1").getByRole("button", { name: "Edit" }).click();
  await expect(page.getByRole("heading", { name: "Edit gathering" })).toBeVisible();
  await expect(page.getByText(/2 people have asked to join, so who can join and the questions stay as they are/)).toBeVisible();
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
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("2 places are already taken, so the group can't be smaller than 3 including you.")).toBeVisible();
  await page.getByLabel("Group size").fill("6");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText(/everyone who has asked to join will be told about the new date and time and place/)).toBeVisible();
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
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download my data" }).click();
  expect((await download).suggestedFilename()).toBe("mehfil-data-2026-12-26.json");
  await page.getByText("Delete my account", { exact: true }).first().click();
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
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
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

test("a confirmed guest pays the host by UPI and gives the reference", async ({ page }) => {
  const priced = { ...event, id: "priced-2", title: "Pottery evening", priceInr: 400, joinMode: "open" };
  const payment = { status: "due", amount: 800, dueAt: "2098-12-31T12:30:00Z", code: "MEHFIL REQ7AB", upiId: "mira.kapoor@okhdfc", payeeName: "Mira Kapoor" };
  await mockLiveBackend(page, true, true, { extraEvents: [priced], requests: [{ id: "req-7ab", eventId: "priced-2", user: "guest-1", note: "Hi", status: "approved", token: "pass-7", ticketCode: "MF-7", checkedIn: false, seats: 2, payment }] });
  await page.goto("/r/priced-2/");
  const card = page.locator(".live-pay");
  await expect(card.getByRole("heading", { name: "Pay ₹800 to Mira to keep your place" })).toBeVisible();
  await expect(card).toContainText("₹400 × 2 places");
  await expect(card).toContainText("Wed, 31 Dec, 6 pm");
  await expect(card.locator(".live-pay-upi code")).toHaveText("mira.kapoor@okhdfc");
  await expect(card).toContainText("MEHFIL REQ7AB");
  // On a laptop the QR is shown; it encodes the payee, amount and note.
  await expect(card.getByRole("img", { name: /UPI QR code to pay ₹800 to Mira/ })).toBeVisible();
  await expectAccessible(page);
  // A reference that isn't 12 digits is caught before sending.
  await card.getByLabel(/Enter the 12-digit UPI reference/).fill("12345");
  await card.getByRole("button", { name: "I've paid" }).click();
  await expect(card.getByRole("alert")).toContainText("12 digits");
  expect(sent.paid).toBeUndefined();
  await card.getByLabel(/Enter the 12-digit UPI reference/).fill("4123 5678 9012");
  await card.getByRole("button", { name: "I've paid" }).click();
  await expect(page.getByText("Thanks. Mira will confirm once they see it.")).toBeVisible();
  expect(sent.paid).toMatchObject({ eventId: "priced-2", ref: "412356789012" });
  await expect(card.getByRole("heading", { name: "Payment sent · waiting for Mira" })).toBeVisible();
  await expect(card.locator(".live-pay-ref")).toHaveText("4123 5678 9012");
  // My gatherings shows where it stands.
  await page.goto("/my-gatherings/");
  await expect(page.getByText("Payment sent · waiting for Mira to confirm")).toBeVisible();
});

test("on a phone the guest gets a button that opens their UPI app", async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 800 } });
  const page = await context.newPage();
  const priced = { ...event, id: "priced-3", title: "Pottery evening", priceInr: 400, joinMode: "open" };
  await mockLiveBackend(page, true, true, { extraEvents: [priced], requests: [{ id: "req-8cd", eventId: "priced-3", user: "guest-1", note: "Hi", status: "approved", token: "pass-8", checkedIn: false, seats: 1,
    payment: { status: "due", amount: 400, code: "MEHFIL REQ8CD", upiId: "mira.kapoor@okhdfc", payeeName: "Mira Kapoor" } }] });
  await page.goto("/r/priced-3/");
  await expect(page.getByRole("link", { name: "Pay ₹400 with a UPI app" })).toHaveAttribute("href", "upi://pay?pa=mira.kapoor%40okhdfc&pn=Mira%20Kapoor&am=400.00&cu=INR&tn=MEHFIL%20REQ8CD");
  await expect(page.getByText("Pay before the gathering starts.")).toBeVisible();
  // The pass reminds them too.
  await page.goto("/events/#view=pass&event=priced-3");
  await expect(page.locator(".live-pay-nudge")).toContainText("Pay ₹400 to keep your place.");
  await context.close();
});

test("hosts confirm payments and see refunds they owe", async ({ page }) => {
  const mine = { ...event, id: "mine-pay", title: "Supper club", host: "guest-1", priceInr: 300 };
  await mockLiveBackend(page, true, true, { extraEvents: [mine], hostUpi: "mira@okhdfc", requests: [
    { id: "r-sent", eventId: "mine-pay", user: "u-a", guestName: "Aanya Rao", status: "approved", token: "", checkedIn: false, seats: 1, payment: { status: "sent", amount: 300, ref: "412356789012", code: "MEHFIL RSENT1" } },
    { id: "r-due", eventId: "mine-pay", user: "u-b", guestName: "Kabir Shah", status: "approved", token: "", checkedIn: false, seats: 1, payment: { status: "due", amount: 300, dueAt: "2098-12-31T12:30:00Z", code: "MEHFIL RDUE01" } },
    { id: "r-refund", eventId: "mine-pay", user: "u-c", guestName: "Zoya Ali", status: "cancelled", token: "", checkedIn: false, seats: 1, payment: { status: "refund_due", amount: 300, code: "MEHFIL RREF01" } },
  ] });
  await page.goto("/host/?event=mine-pay");
  await expect(page.getByText("1 payment to confirm")).toBeVisible();
  await expect(page.locator(".live-host-pay").filter({ hasText: "412356789012" })).toContainText("₹300 sent · check your bank");
  await expect(page.getByText("₹300 due by Wed, 31 Dec, 6 pm")).toBeVisible();
  const refunds = page.getByRole("region", { name: "Refunds to send for Supper club" });
  await expect(refunds).toContainText("Zoya Ali");
  await expectAccessible(page);
  await page.getByRole("button", { name: "Received Aanya's payment" }).click();
  await expect(page.getByText("Marked Aanya's payment as received.")).toBeVisible();
  expect(sent.settled).toEqual({ requestId: "r-sent", action: "received" });
  page.once("dialog", (dialog) => dialog.accept());
  await refunds.getByRole("button", { name: "Mark refunded: Zoya" }).click();
  await expect(page.getByText("Marked Zoya's refund as sent.")).toBeVisible();
  expect(sent.settled).toEqual({ requestId: "r-refund", action: "refunded" });
  // The UPI ID guests pay is shown in Host studio and can be changed.
  await page.getByText("Payments by UPI").click();
  await expect(page.locator(".live-host-payments .live-pay-upi code")).toHaveText("mira@okhdfc");
});

test("a guest who paid right at the deadline can still give the reference for 30 minutes", async ({ page }) => {
  const priced = { ...event, id: "priced-4", title: "Pottery evening", priceInr: 400, joinMode: "open" };
  const justReleased = new Date(Date.now() - 10 * 60_000).toISOString();
  await mockLiveBackend(page, true, true, { extraEvents: [priced], requests: [{ id: "req-9ef", eventId: "priced-4", user: "guest-1", note: "Hi", status: "cancelled", token: "", checkedIn: false, seats: 1,
    payment: { status: "expired", amount: 400, dueAt: justReleased, code: "MEHFIL REQ9EF" } }] });
  await page.goto("/r/priced-4/");
  const card = page.locator(".live-pay");
  await expect(card).toContainText("Your place was released");
  await expect(card).toContainText("If your place is still free you get it back. If it has gone, Mira refunds you.");
  await expectAccessible(page);
  await card.getByLabel(/Paid just before the deadline/).fill("9876 5432 1098");
  await card.getByRole("button", { name: "I've paid" }).click();
  await expect(page.getByText("Your place is back. Mira will confirm the payment once they see it.")).toBeVisible();
  expect(sent.paid).toMatchObject({ eventId: "priced-4", ref: "987654321098" });
});

test("after the 30 minutes, a released place just says so", async ({ page }) => {
  const priced = { ...event, id: "priced-5", title: "Pottery evening", priceInr: 400, joinMode: "open" };
  await mockLiveBackend(page, true, true, { extraEvents: [priced], requests: [{ id: "req-0aa", eventId: "priced-5", user: "guest-1", note: "Hi", status: "cancelled", token: "", checkedIn: false, seats: 1,
    payment: { status: "expired", amount: 400, dueAt: new Date(Date.now() - 45 * 60_000).toISOString(), code: "MEHFIL REQ0AA" } }] });
  await page.goto("/r/priced-5/");
  await expect(page.locator(".live-pay")).toContainText("You can ask again if there's room.");
  await expect(page.getByLabel(/Paid just before the deadline/)).toHaveCount(0);
});

test("people add their socials by link or username, and they show on their profile", async ({ page }) => {
  await mockLiveBackend(page, true, true, { people: { "host-2": { name: "Riya S.", socials: { instagram: "riya.sen", snapchat: "riyasnaps", linkedin: "riya-sen-12", x: "riya_s" } } } });
  await page.goto("/signin");
  // A link to some other site, or a malformed username, is caught next to the field.
  await page.getByLabel("Instagram").fill("https://evil.example/riya");
  await page.getByLabel("X (Twitter)").fill("this_is_way_too_long");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("That doesn't look like an Instagram username or profile link.")).toBeVisible();
  await expect(page.getByLabel("Instagram")).toBeFocused();
  await expect(page.getByLabel("X (Twitter)")).toHaveAttribute("aria-invalid", "true");
  // Pasted links become usernames.
  await page.getByLabel("Instagram").fill("https://www.instagram.com/mira.k/?igsh=abc");
  await page.getByLabel("LinkedIn").fill("linkedin.com/in/mira-kapoor");
  await page.getByLabel("X (Twitter)").fill("@mira_k");
  const save = page.waitForRequest((r) => new URL(r.url()).pathname.replace(/\/$/, "").endsWith("/api/v1/users/me") && r.method() === "PATCH");
  await page.getByRole("button", { name: "Save profile" }).click();
  expect(JSON.parse((await save).postData() || "{}").socials).toEqual({ instagram: "mira.k", snapchat: "", linkedin: "mira-kapoor", x: "mira_k" });
  await expectAccessible(page);
  // On someone's profile, each one is a link Mehfil built to the real network.
  await page.goto("/u/host-2/");
  const socials = page.getByRole("list", { name: "Riya's social profiles" });
  await expect(socials.getByRole("link", { name: /Riya on Instagram: @riya\.sen/ })).toHaveAttribute("href", "https://www.instagram.com/riya.sen/");
  await expect(socials.getByRole("link", { name: /Riya on Snapchat/ })).toHaveAttribute("href", "https://www.snapchat.com/add/riyasnaps");
  await expect(socials.getByRole("link", { name: /Riya on LinkedIn/ })).toHaveAttribute("href", "https://www.linkedin.com/in/riya-sen-12/");
  await expect(socials.getByRole("link", { name: /Riya on X \(Twitter\)/ })).toHaveAttribute("target", "_blank");
  await expectAccessible(page);
});

test("at the door, checking in a guest who hasn't paid asks the host first", async ({ page }) => {
  await page.clock.install({ time: new Date(`${event.date}T17:45:00+05:30`) });
  const hosted = { ...event, id: "hosted-paid", host: "guest-1", priceInr: 300 };
  await mockLiveBackend(page, true, true, { extraEvents: [hosted], requests: [
    { id: "p1", eventId: hosted.id, user: "u1", status: "approved", guestName: "Aanya Rao", checkedIn: false, token: "", passHashes: [], payment: { status: "due", amount: 300, code: "MEHFIL P1" } },
    { id: "p2", eventId: hosted.id, user: "u2", status: "approved", guestName: "Kabir Shah", checkedIn: false, token: "", passHashes: [], payment: { status: "received", amount: 300, code: "MEHFIL P2" } },
  ] });
  sent.checkIns = [];
  await page.goto(`/events/#view=checkin&event=${hosted.id}`);
  // Saying no leaves them waiting.
  page.once("dialog", (d) => { expect(d.message()).toContain("Aanya Rao hasn't paid yet (₹300 due)"); void d.dismiss(); });
  await page.getByRole("button", { name: "Check in Aanya Rao" }).click();
  await expect(page.getByRole("button", { name: "Check in Aanya Rao" })).toBeVisible();
  expect(sent.checkIns).toEqual([]);
  // Saying yes checks them in; a paid guest goes straight through.
  page.once("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: "Check in Aanya Rao" }).click();
  await expect(page.getByText("Aanya Rao checked in.")).toBeVisible();
  await page.getByRole("button", { name: "Check in Kabir Shah" }).click();
  await expect(page.getByText("Kabir Shah checked in.")).toBeVisible();
  expect(sent.checkIns).toEqual([{ eventId: hosted.id, requestId: "p1" }, { eventId: hosted.id, requestId: "p2" }]);
});

import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test.skip(process.env.NEXT_PUBLIC_MEHFIL_MODE !== "production", "Run with the live mode and mock Supabase browser credentials.");

const event = {
  id: "live-flow-event", title: "A small board game evening", category: "Board games",
  area: "Kothrud", city: "Pune", date: "2099-01-01", time: "18:00", end: "20:00",
  capacity: 6, host: "host-1", description: "Meet neighbours over a few games.",
  rules: "Be kind.", address: "Exact address is shared on the gathering day",
  color: "orange", symbol: "dice", joinMode: "approval", status: "published",
};

async function mockLiveBackend(page: Page, signedIn: boolean, approvedHost = false) {
  let profile = {
    id: "guest-1", phone: "+919000000001", name: approvedHost ? "Mira" : "New member",
    email: approvedHost ? "mira@example.com" : "", dob: approvedHost ? "1990-01-01" : undefined as string | undefined,
    verified: true, hostVerified: approvedHost, role: approvedHost ? "host" : "guest", kycStatus: "unverified",
  };
  let events = [event];
  let requests: Array<Record<string, unknown>> = [];
  let messages: Array<Record<string, unknown>> = [];
  let hostApplication: { status: string } | null = null;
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
    const { pathname } = new URL(route.request().url());
    const method = route.request().method();
    const reply = (data: unknown) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data }) });
    if (pathname === "/api/v1/cities") {
      const q = (new URL(route.request().url()).searchParams.get("q") || "").toLowerCase();
      return reply(q.startsWith("pun") ? [{ name: "Pune", state: "Maharashtra", value: "Pune" }] : []);
    }
    if (pathname === "/api/v1/state") return reply({ events, requests, messages, reviews: [], reports: [] });
    if (pathname === "/api/v1/users/me" && method === "GET") return reply(profile);
    if (pathname === "/api/v1/users/me" && method === "PATCH") {
      profile = { ...profile, ...JSON.parse(route.request().postData() || "{}") };
      return reply(profile);
    }
    if (pathname === "/api/v1/host/application" && method === "GET") return reply(hostApplication);
    if (pathname === "/api/v1/host/application" && method === "POST") {
      hostApplication = { status: "pending" };
      return reply(hostApplication);
    }
    if (pathname === "/api/v1/events" && method === "POST") {
      const payload = JSON.parse(route.request().postData() || "{}");
      const created = { ...payload, id: "created-event", host: "guest-1", status: "published" };
      events = [...events, created];
      return reply(created);
    }
    const detail = events.find((item) => pathname === `/api/v1/events/${item.id}`);
    if (detail) return reply(detail);
    const quotaEvent = events.find((item) => pathname === `/api/v1/events/${item.id}/quota`);
    if (quotaEvent) return reply({ totalCapacity: quotaEvent.capacity - 1, totalTaken: requests.length, availableSpots: quotaEvent.capacity - 1 - requests.length });
    if (pathname === `/api/v1/events/${event.id}/rsvp` && method === "POST") {
      requests = [{ id: "request-1", eventId: event.id, user: "guest-1", note: "Hello", status: "approved", token: "pass-1", checkedIn: false, ticketCode: "MF-123" }];
      return reply({ status: "approved", request: requests[0] });
    }
    if (pathname === `/api/v1/events/${event.id}/reports` && method === "POST") {
      return reply({ id: "report-1", status: "pending" });
    }
    if (pathname === `/api/v1/events/${event.id}/messages` && method === "GET") {
      return reply({ items: messages, nextCursor: null });
    }
    if (pathname === `/api/v1/events/${event.id}/messages` && method === "POST") {
      const text = JSON.parse(route.request().postData() || "{}").text;
      const message = { id: `message-${messages.length + 1}`, eventId: event.id, user: "guest-1", text, createdAt: new Date().toISOString() };
      messages = [...messages, message];
      return reply(message);
    }
    if (pathname === `/api/v1/events/${event.id}/reviews` && method === "GET") return reply([]);
    return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ success: false, error: "Missing mock route" }) });
  });
}

async function expectAccessible(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }))).toEqual([]);
}

test("live discovery filters and a direct gathering link keep the user oriented", async ({ page }) => {
  await mockLiveBackend(page, false);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Find your next gathering." })).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: "test-results/live-discovery.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.screenshot({ path: "test-results/live-discovery-mobile.png", fullPage: true });
  await page.getByLabel("Search gatherings").fill("music");
  await expect(page.getByRole("heading", { name: "No gatherings match yet." })).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await page.getByRole("button", { name: /A small board game evening/ }).click();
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
  await expect(page.getByRole("button", { name: /A small board game evening/ })).toBeVisible();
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
  await page.route("**/api/v1/grievances", (route) => route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ success: true, data: { id: "report-ref-123", received: true } }) }));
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
  await page.getByText("Report a safety concern").click();
  await page.getByLabel("What happened?").fill("The venue information needs review.");
  await page.getByRole("button", { name: "Submit report" }).click();
  await expect(page.getByText("Report submitted.")).toBeVisible();
  await page.getByRole("button", { name: /My gatherings/ }).click();
  await expect(page.getByText("Confirmed", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Pass" })).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: "test-results/live-plans.png", fullPage: true });
  await page.getByRole("button", { name: "Room" }).click();
  await page.getByLabel("Message", { exact: true }).fill("See everyone there!");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("See everyone there!")).toBeVisible();
  await page.getByRole("button", { name: "Show entry pass" }).click();
  await expect(page.getByText("Entry code: MF-123")).toBeVisible();
  await page.getByRole("button", { name: "← Room" }).click();
  await page.getByRole("button", { name: "Feedback" }).click();
  await expect(page.getByText("You can leave feedback after the gathering day.")).toBeVisible();
});

test("live host application guides profile completion and shows the review state", async ({ page }) => {
  await mockLiveBackend(page, true);
  await page.goto("/#view=host");
  await expect(page.getByRole("heading", { name: "Host studio" })).toBeVisible();
  await page.getByRole("button", { name: "Complete profile" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Aanya");
  await page.getByLabel("Email", { exact: true }).fill("aanya@example.com");
  await page.getByLabel("Date of birth").fill("2000-01-01");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Application status: not submitted.")).toBeVisible();
  await page.getByLabel("Tell us about the gathering and venue you plan to host").fill("I have permission to use our community hall.");
  await page.getByRole("button", { name: "Apply to host" }).click();
  await expect(page.getByText("Application status: pending.")).toBeVisible();
  await expectAccessible(page);
});

test("approved host can publish a free gathering and reach its management screen", async ({ page }) => {
  await mockLiveBackend(page, true, true);
  await page.goto("/#view=host");
  await page.getByRole("button", { name: "Create a gathering" }).click();
  await page.getByLabel("Title").fill("Neighbourhood chess evening");
  await page.getByLabel("Description").fill("Bring a chess board and meet neighbours.");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByLabel("City").fill("Atlantis");
  await page.getByLabel("Neighbourhood").fill("Kothrud");
  await page.getByLabel("Date", { exact: true }).fill("2099-01-02");
  await page.getByLabel("Start time").fill("18:00");
  await page.getByLabel("End time").fill("20:00");
  await page.getByLabel("Exact address").fill("Community hall, Kothrud");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByLabel("Neighbourhood")).toBeVisible();
  expect(await page.getByLabel("City").evaluate((input: HTMLInputElement) => input.validationMessage)).toContain("Choose a city");
  await page.getByLabel("City").fill("pune");
  await page.getByRole("button", { name: "Previous step" }).click();
  await expect(page.getByLabel("Title")).toHaveValue("Neighbourhood chess evening");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.locator(".live-create-summary")).toContainText("Neighbourhood chess evening · Games");
  await expect(page.locator(".live-create-summary")).toContainText("Kothrud, Pune");
  await page.getByLabel("House rules").fill("Be kind to new players.");
  await page.getByRole("button", { name: "Publish gathering" }).click();
  await expect(page.getByRole("heading", { name: "Neighbourhood chess evening" })).toBeVisible();
  await page.getByRole("button", { name: "Manage guest list" }).click();
  await expect(page.getByText("0 confirmed · 0 awaiting review · 0 waitlisted")).toBeVisible();
  await expectAccessible(page);
});

test("sign-out clears a previously revealed address even when refreshing fails", async ({ page }) => {
  await mockLiveBackend(page, true);
  let signedOut = false;
  const privateEvent = { ...event, address: "Private home address, Kothrud" };
  await page.route("**/api/v1/state", (route) => signedOut
    ? route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ success: false, error: "Database unavailable" }) })
    : route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { events: [privateEvent], requests: [], messages: [], reviews: [], reports: [] } }) }));
  await page.route(`**/api/v1/events/${event.id}`, (route) => signedOut
    ? route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ success: false, error: "Database unavailable" }) })
    : route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: privateEvent }) }));
  await page.route("https://mock.supabase.co/auth/v1/logout**", (route) => {
    signedOut = true;
    return route.fulfill({ status: 204 });
  });
  await page.goto(`/#view=event&event=${event.id}`);
  await expect(page.getByText("Private home address, Kothrud")).toBeVisible();
  await page.getByRole("button", { name: "Account" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.evaluate((id) => { window.location.hash = `view=event&event=${id}`; }, event.id);
  await expect(page.getByText("Private home address, Kothrud")).toHaveCount(0);
});

import { test, expect, Page } from "@playwright/test";
import { initialAuth } from "../lib/auth";
import AxeBuilder from "@axe-core/playwright";
import QRCode from "qrcode";
import { seed } from "../lib/domain";
async function account(page: Page, id: string) {
  await expect(page.locator("main")).toHaveAttribute("data-ready", "true");
  await page.evaluate(
    ({ a, id }) =>
      localStorage.setItem(
        "mehfil-demo-auth-v1",
        JSON.stringify({ ...a, activeId: id }),
      ),
    { a: initialAuth, id },
  );
}
async function open(page: Page, view = "discover", id = "You", mode = "guest") {
  await page.goto("/");
  await account(page, id);
  await page.goto(`/#view=${view}&event=sunday-table&mode=${mode}`);
  await page.reload();
  await expect(page.locator("main")).toHaveAttribute("data-ready", "true");
}
async function demoClock(page: Page, value: string) {
  const control = page.locator(".demo-controls");
  if (!(await control.evaluate((el) => (el as HTMLDetailsElement).open)))
    await control.locator("summary").click();
  await page.getByLabel("Gathering timeline").selectOption(value);
  await control.locator("summary").click();
}
test("demo OTP, adult onboarding, identity + host verification, logout and guarded views", async ({
  page,
}) => {
  await page.goto("/#view=plans");
  await page.getByLabel("Mobile number", { exact: true }).fill("9000000006");
  if (!(await page.getByLabel("Mobile number", { exact: true }).inputValue()))
    await page.getByLabel("Mobile number", { exact: true }).fill("9000000001");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Verification code").fill("000000");
  await page.getByRole("button", { name: "Verify code" }).click();
  await expect(page.locator(".auth-error")).toContainText(
    "Check it and try again",
  );
  await page.getByLabel("Verification code").fill("123456");
  await page.getByRole("button", { name: "Verify code" }).click();
  await page.getByLabel("Display name").fill("Alex");
  if (await page.getByLabel("Your age", { exact: false }).count())
    await page.getByLabel("Your age", { exact: false }).fill("25");
  if (!(await page.getByLabel("Display name").inputValue()))
    await page.getByLabel("Display name").fill("Alex");
  await page.getByLabel("Email address").fill("alex@gmail.com");
  await page.getByRole("button", { name: "Create profile" }).click();
  if (await page.getByLabel("Your age", { exact: false }).count())
    await page.getByLabel("Your age", { exact: false }).fill("25");
  await page.getByRole("button", { name: "Complete host setup" }).click();
  await expect(
    page.getByText("✓ Host setup complete", { exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/mehfil-auth-profile.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Log out" }).click();
  await page.goto("/#view=room&event=sunday-table&mode=host");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Sign in." })).toBeVisible();
});
test("authenticated guest and correct host complete request, chat, QR, check-in and feedback", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await open(page, "event");

  await page
    .getByLabel("Tell the host about yourself", { exact: false })
    .fill("I can help tidy up.");
  if (await page.getByLabel("Your age", { exact: false }).count())
    await page.getByLabel("Your age", { exact: false }).fill("25");
  await page
    .getByRole("button", { name: /^Request to join(?: for Rs [\d,]+)?$/ })
    .click();
  await expect(page.locator(".status-line")).toBeVisible();
  await account(page, "Mira");
  await page.goto("/#view=dashboard&event=sunday-table&mode=host");
  await page.reload();
  await page
    .locator(".applicant")
    .filter({ hasText: "Aanya" })
    .getByRole("button", { name: "Approve", exact: true })
    .click();
  await account(page, "You");
  await page.goto("/#view=room&event=sunday-table&mode=guest");
  await page.reload();
  await page.getByLabel("Message to the room").fill("See you soon");
  await page.getByRole("button", { name: "Send", exact: false }).click();
  await expect(page.getByText("See you soon", { exact: true })).toBeVisible();
  await demoClock(page, "during");
  await expect(page.getByText("12 Maple Lane")).toBeVisible();
  await page.getByRole("button", { name: "Entry pass", exact: true }).click();
  await expect(page.getByAltText("Entry QR code")).toBeVisible();
  await page.getByText("Show entry code").click();
  const token = (await page.locator("code").textContent())!;
  await account(page, "Mira");
  await page.goto("/#view=scanner&event=sunday-table&mode=host");
  await page.reload();
  await page.getByLabel("Entry code", { exact: true }).fill(token);
  await page.getByRole("button", { name: "Validate & check in" }).click();
  await expect(page.getByRole("status")).toContainText("Guest checked in");
  await page.getByRole("button", { name: "Validate & check in" }).click();
  await expect(page.getByRole("status")).toContainText("already");
  await page.getByRole("button", { name: "Feedback", exact: true }).click();
  await demoClock(page, "after");
  await page
    .getByRole("combobox", { name: "Rating", exact: true })
    .selectOption("5");
  await page.getByRole("button", { name: "Submit feedback" }).click();
  await expect(page.getByText("Your review is saved and hidden")).toBeVisible();
  await account(page, "You");
  await page.goto("/#view=reviews&event=sunday-table&mode=guest");
  await page.reload();
  await demoClock(page, "after");
  await page
    .getByRole("combobox", { name: "Rating", exact: true })
    .selectOption("5");
  await page.getByRole("button", { name: "Submit feedback" }).click();
  await expect(page.getByText("Both reviews are in.")).toBeVisible();
  expect(errors).toEqual([]);
});
test("a different verified host cannot approve another host requests", async ({
  page,
}) => {
  await open(page, "dashboard", "Arjun", "host");
  await expect(
    page.getByRole("button", { name: "Approve", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByText("You cannot approve their requests."),
  ).toBeVisible();
});
test("event creation, deep link refresh, filters, storage recovery and camera fallback", async ({
  page,
}) => {
  await open(page, "create", "Mira", "host");
  await page.getByLabel("Gathering name").fill("Sketchbook Sunday");
  await page.getByLabel("Neighbourhood", { exact: true }).fill("Indiranagar");
  await page
    .getByRole("button", { name: "Choose gathering city", exact: true })
    .click();
  await page.getByLabel("Gathering city", { exact: true }).fill("Pune");
  await page
    .getByRole("option", { name: "Pune Maharashtra", exact: true })
    .click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "test-results/mehfil-draft-phone.png",
    fullPage: true,
  });
  await page.getByLabel("Date", { exact: true }).fill("2026-11-15");
  await page.getByLabel("Starts (IST)").fill("15:00");
  await page.getByLabel("Ends (IST)").fill("17:00");
  await page.getByLabel("The plan", { exact: true }).fill("Draw together");
  await page.getByLabel("Meeting address").fill("Fictional lane");
  await page.getByLabel("House rules", { exact: true }).fill("Be respectful");
  if (await page.getByLabel("Your age", { exact: false }).count())
    await page.getByLabel("Your age", { exact: false }).fill("25");
  await page.getByRole("button", { name: "Create locally" }).click();
  await expect(page.getByRole("status")).toContainText("Gathering created");
  await page.goto("/#view=scanner&event=sunday-table&mode=host");
  await page.reload();
  await page.getByRole("button", { name: "Open camera scanner" }).click();
  await expect(page.getByRole("status")).toContainText(
    /No camera found|Camera permission denied|Camera unavailable/,
  );
  await page.goto("/#view=event&event=listening-room&mode=guest");
  await page.reload();
  await expect(page.locator("h1")).toHaveText("Bring a song. Stay a while.");
  await page.getByRole("button", { name: "Discover", exact: true }).click();
  await page.getByLabel("Gathering date").fill("2027-01-01");
  await expect(page.getByText("No gatherings match just yet.")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.locator(".event-preview")).toHaveCount(
    seed.events.length + 1,
  );
});
test("responsive matrix with demo account pages and no horizontal overflow", async ({
  page,
}) => {
  test.setTimeout(120000);
  await open(page, "discover", "Mira", "host");
  for (const [width, height] of [
    [320, 740],
    [390, 844],
    [430, 932],
    [768, 1024],
    [1280, 900],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    for (const view of [
      "discover",
      "event",
      "dashboard",
      "create",
      "room",
      "scanner",
      "plans",
      "account",
      "notifications",
    ]) {
      await page.goto(`/#view=${view}&event=sunday-table&mode=host`);
      await page.reload();
      await expect(page.locator("h1")).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `${view}:${width}`,
      ).toBeTruthy();
      if ([390, 1280].includes(width))
        await page.screenshot({
          path: `test-results/mehfil-auth-${view}-${width}.png`,
          fullPage: true,
        });
    }
  }
});

test("frictionless guest request, sticky phone action and preserved sign-in context", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#view=event&event=sunday-table&mode=guest");
  await expect(
    page.getByRole("button", { name: "Request a seat" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Request a seat" }).click();
  if (await page.getByLabel("Your age", { exact: false }).count())
    await page.getByLabel("Your age", { exact: false }).fill("25");
  await page
    .getByRole("button", { name: /^Request to join(?: for Rs [\d,]+)?$/ })
    .click();
  if (!(await page.getByLabel("Mobile number", { exact: true }).inputValue()))
    await page.getByLabel("Mobile number", { exact: true }).fill("9000000001");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Verification code").fill("123456");
  await page.getByRole("button", { name: "Verify code" }).click();
  await page.getByRole("button", { name: "Continue to gatherings" }).click();
  await expect(page.locator(".detail-title")).toContainText("One more round?");
  if (await page.getByLabel("Your age", { exact: false }).count())
    await page.getByLabel("Your age", { exact: false }).fill("25");
  await page
    .getByRole("button", { name: /^Request to join(?: for Rs [\d,]+)?$/ })
    .click();
  await expect(page.locator(".status-line")).toContainText("pending");
  await page.screenshot({
    path: "test-results/mehfil-ux-request-phone.png",
    fullPage: false,
  });
});

test("a verified host can join another gathering without changing roles", async ({
  page,
}) => {
  await open(page, "event", "Arjun", "host");
  if (await page.getByLabel("Your age", { exact: false }).count())
    await page.getByLabel("Your age", { exact: false }).fill("25");
  await page
    .getByRole("button", { name: /^Request to join(?: for Rs [\d,]+)?$/ })
    .click();
  await expect(page.locator(".status-line")).toContainText("pending");
  await page.goto("/#view=event&event=listening-room&mode=guest");
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Manage gathering", exact: false }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /^Request to join(?: for Rs [\d,]+)?$/ }),
  ).toHaveCount(0);
});

test("guest cancellation frees seat and host queue focuses on pending guests", async ({
  page,
}) => {
  await open(page, "event");
  if (await page.getByLabel("Your age", { exact: false }).count())
    await page.getByLabel("Your age", { exact: false }).fill("25");
  await page
    .getByRole("button", { name: /^Request to join(?: for Rs [\d,]+)?$/ })
    .click();
  page.once("dialog", (d) => d.accept());
  await page
    .getByRole("button", { name: "Cancel request", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Request cancelled");
  if (await page.getByLabel("Your age", { exact: false }).count())
    await page.getByLabel("Your age", { exact: false }).fill("25");
  await page
    .getByRole("button", { name: /^Request to join(?: for Rs [\d,]+)?$/ })
    .click();
  await account(page, "Mira");
  await page.goto("/#view=dashboard&event=sunday-table&mode=host");
  await page.reload();
  await expect(page.locator(".queue-tabs")).toContainText("Needs review (2)");
  await page
    .locator(".applicant")
    .filter({ hasText: "Aanya" })
    .getByRole("button", { name: "Approve", exact: true })
    .click();
  await expect(
    page.locator(".applicant").filter({ hasText: "Aanya" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Confirmed (1)" }).click();
  await expect(
    page.locator(".applicant").filter({ hasText: "Aanya" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Dismiss notification" }).click();
  await page.evaluate(() => {
    (document.activeElement as HTMLElement)?.blur();
    window.scrollTo(0, 0);
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "test-results/mehfil-queue-phone.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1280, height: 844 });
  await page.screenshot({
    path: "test-results/mehfil-queue-desktop.png",
    fullPage: true,
  });
  await account(page, "You");
  await page.goto("/#view=event&event=sunday-table&mode=guest");
  await page.reload();
  page.once("dialog", (d) => d.accept());
  await page
    .getByRole("button", { name: "Cancel request", exact: true })
    .click();
  await page.goto("/#view=pass&event=sunday-table&mode=guest");
  await page.reload();
  await expect(page.getByAltText("Entry QR code")).toHaveCount(0);
  await page.goto("/#view=room&event=sunday-table&mode=guest");
  await page.reload();
  await expect(page.getByLabel("Message to the room")).toHaveCount(0);
});

test("reference photographs load locally without third-party image requests", async ({
  page,
}) => {
  const remote: string[] = [];
  page.on("request", (r) => {
    if (
      r.resourceType() === "image" &&
      !new URL(r.url()).pathname.startsWith("/images/") &&
      !r.url().includes("favicon")
    )
      remote.push(r.url());
  });
  await page.goto("/");
  const images = page.locator(".photo-art img");
  await expect(page.locator(".event-grid .photo-art img")).toHaveCount(
    seed.events.length,
  );
  await expect(images).toHaveCount(seed.events.length + 1);
  for (const img of await images.all()) {
    await img.scrollIntoViewIfNeeded();
    await expect
      .poll(() =>
        img.evaluate((n: HTMLImageElement) => n.complete && n.naturalWidth > 0),
      )
      .toBeTruthy();
  }
  expect(remote).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: "test-results/mehfil-india-photos-feed-phone.png",
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.screenshot({
    path: "test-results/mehfil-india-photos-feed-desktop.png",
  });
  await page.getByText("Photo credits", { exact: true }).click();
  await expect(
    page.getByRole("link", { name: "Pexels licence" }),
  ).toBeVisible();
});

test("arrival overview and used pass do not expose a reusable QR", async ({
  page,
}) => {
  await open(page, "event");
  if (await page.getByLabel("Your age", { exact: false }).count())
    await page.getByLabel("Your age", { exact: false }).fill("25");
  await page
    .getByRole("button", { name: /^Request to join(?: for Rs [\d,]+)?$/ })
    .click();
  await page.evaluate(() => {
    const k = "mehfil-demo-v1",
      s = JSON.parse(localStorage.getItem(k)!);
    s.requests = s.requests.map((r: any) =>
      r.user === "You" ? { ...r, status: "approved" } : r,
    );
    localStorage.setItem(k, JSON.stringify(s));
  });
  await page.goto("/#view=room&event=sunday-table&mode=guest");
  await page.reload();
  await expect(page.locator(".arrival-strip")).toContainText("Indiranagar");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "test-results/mehfil-arrival-phone.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Show entry pass" }).click();
  await expect(page.getByAltText("Entry QR code")).toBeVisible();
  const qrBounds = await page.getByAltText("Entry QR code").boundingBox();
  expect(qrBounds!.y + qrBounds!.height).toBeLessThan(777);

  await page.screenshot({
    path: "test-results/mehfil-pass-phone.png",
    fullPage: true,
  });
  await page.evaluate(() => {
    const k = "mehfil-demo-v1",
      s = JSON.parse(localStorage.getItem(k)!);
    s.requests = s.requests.map((r: any) =>
      r.user === "You" ? { ...r, checkedIn: true } : r,
    );
    localStorage.setItem(k, JSON.stringify(s));
  });
  await page.reload();
  await expect(page.getByAltText("Entry QR code")).toHaveCount(0);
  await expect(page.getByText("This pass has been used.")).toBeVisible();
  await page.screenshot({
    path: "test-results/mehfil-used-pass-phone.png",
    fullPage: true,
  });
});

test("host draft survives refresh and a created music event keeps its deep link", async ({
  page,
}) => {
  await open(page, "create", "Mira", "host");
  await page.getByLabel("Gathering name").fill("Listening Sunday");
  await page
    .getByRole("combobox", { name: "Category", exact: true })
    .selectOption("Music");
  await page.getByLabel("Neighbourhood", { exact: true }).fill("Koramangala");
  await page
    .getByRole("button", { name: "Choose gathering city", exact: true })
    .click();
  await page.getByLabel("Gathering city", { exact: true }).fill("Pune");
  await page
    .getByRole("option", { name: "Pune Maharashtra", exact: true })
    .click();
  await page.reload();
  await expect(page.getByLabel("Gathering name")).toHaveValue(
    "Listening Sunday",
  );
  await expect(
    page.getByRole("combobox", { name: "Category", exact: true }),
  ).toHaveValue("Music");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "test-results/mehfil-draft-phone.png",
    fullPage: true,
  });
  await page.getByLabel("Date", { exact: true }).fill("2026-11-15");
  await page.getByLabel("Starts (IST)").fill("15:00");
  await page.getByLabel("Ends (IST)").fill("17:00");
  await page.getByLabel("The plan", { exact: true }).fill("Bring a record");
  await page.getByLabel("Meeting address").fill("Sample Lane");
  await page.getByLabel("House rules", { exact: true }).fill("Listen together");
  if (await page.getByLabel("Your age", { exact: false }).count())
    await page.getByLabel("Your age", { exact: false }).fill("25");
  const createButton = page.getByRole("button", { name: "Create locally" });
  await createButton.scrollIntoViewIfNeeded();
  await createButton.dispatchEvent("pointerdown");
  await createButton.focus();
  await expect(
    page.getByRole("navigation", { name: "Main navigation" }),
  ).toBeHidden();
  await createButton.click();
  await expect(page).toHaveURL(/view=dashboard/);
  await page.reload();
  await expect(
    page.getByLabel("Manage gathering", { exact: true }),
  ).toContainText("Listening Sunday");
  expect(
    await page.evaluate(() => localStorage.getItem("mehfil-draft-Mira")),
  ).toBeNull();
  await expect(page.locator("main")).toHaveAttribute("data-ready", "true");
  await expect(
    page
      .getByLabel("Manage gathering", { exact: true })
      .locator("option:checked"),
  ).toHaveText("Listening Sunday · Mira");
  const id = await page
    .getByLabel("Manage gathering", { exact: true })
    .inputValue();
  await page.goto(`/#view=event&event=${id}&mode=guest`);
  await page.reload();
  await expect(page.locator(".detail-title")).toHaveText("Listening Sunday");
  await expect(page.locator(".detail-layout .photo-placeholder")).toBeVisible();
});

test("discard and reset clear drafts while switching accounts keeps them separate", async ({
  page,
}) => {
  await open(page, "create", "Mira", "host");
  await page.getByLabel("Gathering name").fill("Mira draft");
  await account(page, "Arjun");
  await page.reload();
  await expect(page.getByLabel("Gathering name")).toHaveValue("");
  await page.getByLabel("Gathering name").fill("Arjun draft");
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Discard draft" }).click();
  await page.reload();
  await expect(page.getByLabel("Gathering name")).toHaveValue("");
  await account(page, "Mira");
  await page.reload();
  await expect(page.getByLabel("Gathering name")).toHaveValue("Mira draft");
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Reset activity" }).click();
  expect(
    await page.evaluate(() =>
      Object.keys(localStorage).filter((k) => k.startsWith("mehfil-draft-")),
    ),
  ).toEqual([]);
});

test("host studio never shows another host guest list and selector survives reload", async ({
  page,
}) => {
  await open(page, "dashboard", "Arjun", "host");
  await expect(page.locator(".applicant")).toHaveCount(0);
  await expect(
    page.getByText("New to the city. Happy to learn any game!"),
  ).toHaveCount(0);
  await page
    .getByLabel("Manage gathering", { exact: true })
    .selectOption("listening-room");
  await expect(page).toHaveURL(/event=listening-room/);
  await page.reload();
  await expect(
    page.getByLabel("Manage gathering", { exact: true }),
  ).toHaveValue("listening-room");
  await expect(page.locator(".dashboard-stats")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "test-results/mehfil-own-host-phone.png",
    fullPage: true,
  });
});

test("removing access asks first and confirmed removal revokes the guest room", async ({
  page,
}) => {
  await open(page, "dashboard", "Mira", "host");
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await page.getByRole("button", { name: /Confirmed \(1\)/ }).click();
  page.once("dialog", (d) => d.dismiss());
  await page
    .getByRole("button", { name: "Remove access", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Remove access", exact: true }),
  ).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page
    .getByRole("button", { name: "Remove access", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Remove access", exact: true }),
  ).toHaveCount(0);
  await account(page, "Dev");
  await page.goto("/#view=room&event=sunday-table&mode=guest");
  await page.reload();
  await expect(
    page.getByText("This room is private.", { exact: true }),
  ).toBeVisible();
});

test("host camera decodes generated pass frames and stops camera after check-in", async ({
  page,
}) => {
  const image = await QRCode.toDataURL("sample-dev-token", {
    width: 400,
    margin: 4,
  });
  await page.addInitScript(
    ({ image, seed }) => {
      localStorage.setItem(
        "mehfil-demo-v1",
        JSON.stringify({
          ...seed,
          requests: seed.requests.map((r) => ({ ...r, status: "approved" })),
        }),
      );
      Object.defineProperty(navigator, "mediaDevices", {
        value: {
          getUserMedia: async () => {
            const canvas = document.createElement("canvas");
            canvas.width = 640;
            canvas.height = 480;
            const img = new Image();
            img.src = image;
            await img.decode();
            const ctx = canvas.getContext("2d")!;
            ctx.fillStyle = "white";
            ctx.fillRect(0, 0, 640, 480);
            setTimeout(() => ctx.drawImage(img, 120, 40, 400, 400), 1500);
            const stream = canvas.captureStream(10);
            for (const track of stream.getTracks()) {
              const stop = track.stop.bind(track);
              track.stop = () => {
                (window as any).cameraStopped = true;
                stop();
              };
            }
            return stream;
          },
        },
      });
    },
    { image, seed },
  );
  await open(page, "scanner", "Mira", "host");
  await page.getByRole("button", { name: "Open camera scanner" }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator("video")).toBeVisible();
  await page.screenshot({
    path: "test-results/mehfil-camera-preview-phone.png",
    fullPage: true,
  });
  await expect(page.getByRole("status")).toContainText("Guest checked in");
  await expect
    .poll(() => page.evaluate(() => (window as any).cameraStopped))
    .toBe(true);
  await expect(page.locator("video")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Open camera scanner" }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "test-results/mehfil-scanner-phone.png",
    fullPage: true,
  });
});

test("camera permission denial keeps manual entry available", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getUserMedia: async () => {
          throw new DOMException("Denied", "NotAllowedError");
        },
      },
    });
  });
  await open(page, "scanner", "Mira", "host");
  await page.getByRole("button", { name: "Open camera scanner" }).click();
  await expect(page.getByRole("status")).toContainText(
    "Camera permission denied",
  );
  await expect(page.getByLabel("Entry code", { exact: true })).toBeVisible();
  await expect(page.locator("video")).toHaveCount(0);
});

test("host reputation stays blind until both feedback submissions", async ({
  page,
}) => {
  await open(page, "dashboard", "Mira", "host");
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("mehfil-demo-v1")!);
    s.requests[0].status = "approved";
    s.requests[0].checkedIn = true;
    s.reviews = [
      {
        eventId: "sunday-table",
        from: "Mira",
        to: "Dev",
        rating: 4,
        tags: ["Punctual"],
      },
    ];
    localStorage.setItem("mehfil-demo-v1", JSON.stringify(s));
  });
  await page.reload();
  await page.getByRole("button", { name: /Confirmed \(1\)/ }).click();
  await expect(page.locator(".applicant")).toContainText(
    "No completed reviews yet",
  );
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("mehfil-demo-v1")!);
    s.reviews.push({
      eventId: "sunday-table",
      from: "Dev",
      to: "Mira",
      rating: 5,
      tags: ["Welcoming"],
    });
    localStorage.setItem("mehfil-demo-v1", JSON.stringify(s));
  });
  await page.reload();
  await page.getByRole("button", { name: /Confirmed \(1\)/ }).click();
  await expect(page.locator(".applicant")).toContainText(
    "4.0/5 from 1 completed review · Punctual",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "test-results/mehfil-reputation-phone.png",
    fullPage: true,
  });
});

test("feedback requires an intentional rating instead of a preset five stars", async ({
  page,
}) => {
  await open(page, "reviews", "Mira", "host");
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("mehfil-demo-v1")!);
    s.requests[0].status = "approved";
    s.requests[0].checkedIn = true;
    localStorage.setItem("mehfil-demo-v1", JSON.stringify(s));
  });
  await page.reload();
  await demoClock(page, "after");
  await expect(
    page.getByRole("combobox", { name: "Rating", exact: true }),
  ).toHaveValue("");
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("combobox", { name: "Rating", exact: true })
    .evaluate((el) => el.scrollIntoView({ block: "start" }));
  await page.screenshot({ path: "test-results/mehfil-feedback-form-phone.png" });
  await page.getByRole("button", { name: "Submit feedback" }).click();
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("mehfil-demo-v1")!).reviews,
    ),
  ).toEqual([]);
  await page
    .getByRole("combobox", { name: "Rating", exact: true })
    .selectOption("3");
  await page.getByLabel("Respectful", { exact: true }).check();
  await page.getByRole("button", { name: "Submit feedback" }).click();
  await expect(page.getByText("Your review is saved and hidden")).toBeVisible();
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("mehfil-demo-v1")!).reviews[0],
    ),
  ).toMatchObject({ rating: 3, tags: ["Respectful"] });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "test-results/mehfil-feedback-phone.png",
    fullPage: true,
  });
});

test("demo clock stays out of arrival content until requested", async ({
  page,
}) => {
  await open(page, "room", "Mira", "host");
  await expect(page.getByLabel("Gathering timeline")).toBeHidden();
  await expect(page.locator(".arrival-strip")).toBeVisible();
  await demoClock(page, "during");
  await expect(page.getByLabel("Gathering timeline")).toBeHidden();
  await expect(page.getByText("12 Maple Lane")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "test-results/mehfil-arrival-compact-phone.png",
    fullPage: true,
  });
});

test("stale gathering links do not silently open a different event", async ({
  page,
}) => {
  await open(page, "event");
  for (const view of [
    "event",
    "room",
    "pass",
    "reviews",
    "scanner",
    "dashboard",
  ]) {
    await account(page, "Mira");
    await page.goto(`/#view=${view}&event=missing-event&mode=host`);
    await page.reload();
    await expect(
      page.getByRole("heading", {
        name: "This link has no gathering here.",
        exact: true,
      }),
    ).toBeVisible();
    await expect(page.getByAltText("Entry QR code")).toHaveCount(0);
    await expect(page.locator(".applicant")).toHaveCount(0);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "test-results/mehfil-missing-phone.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Browse gatherings", exact: false })
    .last()
    .click();
  await expect(page.locator(".event-preview")).toHaveCount(seed.events.length);
});

test("invalid session recovery preserves valid gatherings", async ({
  page,
}) => {
  await open(page);
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("mehfil-demo-v1")!);
    s.events[0].title = "Saved plan survives";
    localStorage.setItem("mehfil-demo-v1", JSON.stringify(s));
    localStorage.setItem("mehfil-demo-auth-v1", "broken");
  });
  await page.reload();
  await expect(
    page
      .locator(".event-grid")
      .getByRole("heading", { name: "Saved plan survives", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
});
test("account logout syncs to an open private tab", async ({
  page,
  context,
}) => {
  await open(page, "room", "Mira", "host");
  const other = await context.newPage();
  await other.goto("/#view=account");
  await expect(
    other.getByRole("button", { name: "Log out", exact: true }),
  ).toBeVisible();
  await other.getByRole("button", { name: "Log out", exact: true }).click();
  await expect(page.getByLabel("Mobile number", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Message to the room")).toHaveCount(0);
  await other.close();
});

test("custom host names never show internal ids in discovery or joining", async ({
  page,
}) => {
  await open(page, "discover", "Mira", "host");
  await page.evaluate(() => {
    const a = JSON.parse(localStorage.getItem("mehfil-demo-auth-v1")!);
    a.profiles.push({
      ...a.profiles[1],
      id: "host-internal-uuid",
      name: "Kavya",
      phone: "9000000006",
      email: "kavya@example.com",
    });
    localStorage.setItem("mehfil-demo-auth-v1", JSON.stringify(a));
    const s = JSON.parse(localStorage.getItem("mehfil-demo-v1")!);
    s.events[0].host = "host-internal-uuid";
    localStorage.setItem("mehfil-demo-v1", JSON.stringify(s));
  });
  await page.reload();
  await expect(
    page.getByText("Indiranagar, Bengaluru · Hosted by Kavya", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("host-internal-uuid", { exact: false }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "View One more round?", exact: true })
    .click();

  await expect(
    page.getByLabel("Tell the host about yourself", { exact: false }),
  ).toBeVisible();
});

test("a host attending another gathering returns to their guest plans", async ({
  page,
}) => {
  await open(page, "event", "Arjun", "host");
  if (await page.getByLabel("Your age", { exact: false }).count())
    await page.getByLabel("Your age", { exact: false }).fill("25");
  await page
    .getByRole("button", { name: /^Request to join(?: for Rs [\d,]+)?$/ })
    .click();
  await account(page, "Mira");
  await page.goto("/#view=dashboard&event=sunday-table&mode=host");
  await page.reload();
  await page
    .locator(".applicant")
    .filter({ hasText: "Arjun" })
    .getByRole("button", { name: "Approve", exact: true })
    .click();
  await account(page, "Arjun");
  await page.goto("/#view=room&event=sunday-table&mode=host");
  await page.reload();
  await page
    .getByRole("button", { name: "Your gatherings", exact: false })
    .click();
  await expect(page).toHaveURL(/view=plans/);
  await expect(
    page.getByRole("heading", { name: "My gatherings.", exact: true }),
  ).toBeVisible();
});

test("camera rejects a pass removed in another tab while its preview is open", async ({
  page,
  context,
}) => {
  const image = await QRCode.toDataURL("sample-dev-token", {
    width: 400,
    margin: 4,
  });
  await open(page, "scanner", "Mira", "host");
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("mehfil-demo-v1")!);
    s.requests[0].status = "approved";
    localStorage.setItem("mehfil-demo-v1", JSON.stringify(s));
  });
  await page.reload();
  await page.evaluate(async (image) => {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 480;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 640, 480);
    (window as any).showPass = async () => {
      const img = new Image();
      img.src = image;
      await img.decode();
      ctx.drawImage(img, 120, 40, 400, 400);
    };
    Object.defineProperty(navigator, "mediaDevices", {
      value: { getUserMedia: async () => canvas.captureStream(10) },
    });
  }, image);
  await page.getByRole("button", { name: "Open camera scanner" }).click();
  await expect(page.locator("video")).toBeVisible();
  const other = await context.newPage();
  await other.goto("/");
  await expect(other.locator("main")).toHaveAttribute("data-ready", "true");
  await other.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("mehfil-demo-v1")!);
    s.requests[0].status = "removed";
    localStorage.setItem("mehfil-demo-v1", JSON.stringify(s));
  });
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("mehfil-demo-v1")!).requests[0]
            .status,
      ),
    )
    .toBe("removed");
  await page.evaluate(() => (window as any).showPass());
  await expect(page.locator(".notice")).toContainText(
    "Pass is invalid or access was removed",
  );
  expect(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("mehfil-demo-v1")!).requests[0]
          .checkedIn,
    ),
  ).toBe(false);
  await other.close();
});

test("browser back and forward restore routes and unknown routes recover", async ({
  page,
}) => {
  await open(page, "discover", "Mira", "guest");
  await page
    .getByRole("button", {
      name: "View Bring a song. Stay a while.",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Bring a song. Stay a while.",
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "My gatherings", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "My gatherings.", exact: true }),
  ).toBeVisible();
  await page.goBack();
  await expect(
    page.getByRole("heading", {
      name: "Bring a song. Stay a while.",
      exact: true,
    }),
  ).toBeVisible();
  await page.goForward();
  await expect(
    page.getByRole("heading", { name: "My gatherings.", exact: true }),
  ).toBeVisible();
  await page.goto("/#view=not-a-route");
  await expect(page.locator(".event-preview")).toHaveCount(seed.events.length);
  await page.goto("/#view=event");
  await expect(
    page.getByRole("heading", { name: "One more round?", exact: true }),
  ).toBeVisible();
});

test("page navigation moves keyboard focus to the new main content", async ({
  page,
}) => {
  await open(page, "discover", "Mira", "guest");
  await page
    .getByRole("button", { name: "View One more round?", exact: true })
    .click();
  await expect(page.locator("main")).toBeFocused();
  await page
    .getByRole("button", { name: "My gatherings", exact: true })
    .click();
  await expect(page.locator("main")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(
    page.locator("main").locator("a, button, input, select, textarea").first(),
  ).toBeFocused();
});

test("host entry returns to Host studio after signing into a verified demo host", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("main")).toHaveAttribute("data-ready", "true");
  await page.getByRole("button", { name: "Host studio", exact: false }).click();
  await page.getByLabel("Mobile number", { exact: true }).fill("9000000002");
  if (!(await page.getByLabel("Mobile number", { exact: true }).inputValue()))
    await page.getByLabel("Mobile number", { exact: true }).fill("9000000001");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Verification code").fill("123456");
  await page.getByRole("button", { name: "Verify code" }).click();
  await page.getByRole("button", { name: "Continue to Host studio" }).click();
  await expect(page).toHaveURL(/view=dashboard/);
  await expect(
    page.getByRole("heading", { name: "Your guest list.", exact: true }),
  ).toBeVisible();
});

test("profile page shows sign-in after another tab logs out", async ({
  page,
  context,
}) => {
  await open(page, "account", "Mira", "host");
  await expect(
    page.getByRole("heading", { name: "Hello, Mira.", exact: true }),
  ).toBeVisible();
  const other = await context.newPage();
  await other.goto("/#view=account");
  await other.getByRole("button", { name: "Log out", exact: true }).click();
  await expect(page.getByLabel("Mobile number", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Sign in.", exact: true }),
  ).toBeVisible();
  await other.close();
});

test("pass QR matches the currently signed-in guest after account changes", async ({
  page,
  context,
}) => {
  await open(page, "pass", "Mira", "host");
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("mehfil-demo-v1")!);
    s.requests[0].status = "approved";
    s.requests.push({
      ...s.requests[0],
      id: "second",
      user: "You",
      token: "second-guest-pass",
    });
    localStorage.setItem("mehfil-demo-v1", JSON.stringify(s));
  });
  await account(page, "Dev");
  await page.reload();
  const decode = async () => {
    const pixels = await page
      .getByAltText("Entry QR code")
      .evaluate(async (el) => {
        const img = el as HTMLImageElement;
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(img, 0, 0);
        return {
          data: Array.from(
            ctx.getImageData(0, 0, canvas.width, canvas.height).data,
          ),
          width: canvas.width,
          height: canvas.height,
        };
      });
    const { default: jsQR } = await import("jsqr");
    return jsQR(new Uint8ClampedArray(pixels.data), pixels.width, pixels.height)
      ?.data;
  };
  await expect.poll(decode).toBe("sample-dev-token");
  const other = await context.newPage();
  await other.goto("/#view=account");
  await other
    .getByRole("combobox", { name: "Switch account", exact: true })
    .selectOption("You");
  await expect.poll(decode).toBe("second-guest-pass");
  await expect(page.locator(".pass-name")).toContainText("Aanya");
  await other.close();
});

test("clearing browser storage in another tab closes private views", async ({
  page,
  context,
}) => {
  await open(page, "room", "Mira", "host");
  await expect(page.getByLabel("Message to the room")).toBeVisible();
  const other = await context.newPage();
  await other.goto("/");
  await expect(other.locator("main")).toHaveAttribute("data-ready", "true");
  await other.evaluate(() => localStorage.clear());
  await expect(page.getByLabel("Mobile number", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Message to the room")).toHaveCount(0);
  await other.close();
});

test("open host draft resets when another tab switches to a host with no draft", async ({
  page,
  context,
}) => {
  await open(page, "create", "Mira", "host");
  await page.getByLabel("Gathering name").fill("Mira private demo draft");
  const other = await context.newPage();
  await other.goto("/#view=account");
  await other
    .getByRole("combobox", { name: "Switch account", exact: true })
    .selectOption("Arjun");
  await expect(page.getByLabel("Gathering name")).toHaveValue("");
  await page.getByLabel("Gathering name").fill("Arjun draft");
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("mehfil-draft-Mira")!).title,
    ),
  ).toBe("Mira private demo draft");
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("mehfil-draft-Arjun")!).title,
    ),
  ).toBe("Arjun draft");
  await other.close();
});

test("optional introduction treats whitespace as omitted", async ({ page }) => {
  await open(page, "event");

  await page
    .getByLabel("Tell the host about yourself", { exact: false })
    .fill("   ");
  if (await page.getByLabel("Your age", { exact: false }).count())
    await page.getByLabel("Your age", { exact: false }).fill("25");
  await page
    .getByRole("button", { name: /^Request to join(?: for Rs [\d,]+)?$/ })
    .click();
  await expect(page.locator(".status-line")).toContainText("pending");
  expect(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("mehfil-demo-v1")!).requests.find(
          (r: any) => r.user === "You",
        ).note,
    ),
  ).toBe("No introduction added.");
});

test("host updates include incoming requests and open the right guest list", async ({
  page,
}) => {
  await open(page, "notifications", "Mira", "host");
  await expect(
    page.getByRole("button", { name: "Updates 1", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Review guest list", exact: false })
    .click();
  await expect(page).toHaveURL(/view=dashboard/);
  await expect(page.locator(".applicant")).toContainText("Dev");
});

test("phone entry has no account picker and seeded number opens its profile", async ({
  page,
}) => {
  await page.goto("/#view=account");
  await expect(
    page.getByRole("combobox", { name: "Choose an account" }),
  ).toHaveCount(0);
  await expect(page.getByLabel("Mobile number", { exact: true })).toHaveValue(
    "",
  );
  await page.getByLabel("Mobile number", { exact: true }).fill("9000000002");
  await page.getByRole("button", { name: "Continue", exact: false }).click();
  await page.getByLabel("Verification code", { exact: true }).fill("123456");
  await page.getByRole("button", { name: "Verify code", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Hello, Mira.", exact: true }),
  ).toBeVisible();
});

test("demo event time resets when moving to another gathering", async ({
  page,
}) => {
  await open(page, "room", "Mira", "host");
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("mehfil-demo-v1")!);
    s.events[1].host = "Mira";
    localStorage.setItem("mehfil-demo-v1", JSON.stringify(s));
  });
  await page.reload();
  await demoClock(page, "after");
  await page.getByRole("button", { name: "Discover", exact: true }).click();
  await page
    .getByRole("button", {
      name: "View Bring a song. Stay a while.",
      exact: true,
    })
    .click();
  await page
    .locator(".join-panel")
    .getByRole("button", { name: "Manage gathering", exact: false })
    .click();
  await page.getByRole("button", { name: "Event room", exact: false }).click();
  await expect(page.locator(".demo-controls summary")).toContainText(
    "Before the gathering",
  );
});

test("reset clears discovery filters and writes a consistent guest route", async ({
  page,
}) => {
  await open(page, "discover", "Mira", "host");
  await page.getByLabel("Search gatherings").fill("nothing matches");
  await expect(page.getByText("No gatherings match just yet.")).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page
    .getByRole("button", { name: "Reset activity", exact: false })
    .click();
  await expect(page.locator(".event-preview")).toHaveCount(seed.events.length);
  await expect(page).toHaveURL(/event=sunday-table&mode=guest/);
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
});

test("leaving scanner stops the active camera stream", async ({ page }) => {
  await open(page, "scanner", "Mira", "host");
  await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 240;
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getUserMedia: async () => {
          const stream = canvas.captureStream(10);
          for (const track of stream.getTracks()) {
            const stop = track.stop.bind(track);
            track.stop = () => {
              (window as any).stoppedOnLeave = true;
              stop();
            };
          }
          return stream;
        },
      },
    });
  });
  await page.getByRole("button", { name: "Open camera scanner" }).click();
  await expect(page.locator("video")).toBeVisible();
  await page.getByRole("button", { name: "Discover", exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => (window as any).stoppedOnLeave))
    .toBe(true);
  await expect(page.locator("video")).toHaveCount(0);
});

test("camera permission resolving after navigation stops the late stream", async ({
  page,
}) => {
  await open(page, "scanner", "Mira", "host");
  await page.evaluate(() => {
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getUserMedia: () =>
          new Promise((resolve) => {
            (window as any).allowLateCamera = () => {
              const canvas = document.createElement("canvas");
              canvas.width = 320;
              canvas.height = 240;
              const stream = canvas.captureStream(10);
              for (const track of stream.getTracks()) {
                const stop = track.stop.bind(track);
                track.stop = () => {
                  (window as any).lateStreamStopped = true;
                  stop();
                };
              }
              resolve(stream);
            };
          }),
      },
    });
  });
  await page.getByRole("button", { name: "Open camera scanner" }).click();
  await expect
    .poll(() => page.evaluate(() => typeof (window as any).allowLateCamera))
    .toBe("function");
  await page.getByRole("button", { name: "Discover", exact: true }).click();
  await page.evaluate(() => (window as any).allowLateCamera());
  await expect
    .poll(() => page.evaluate(() => (window as any).lateStreamStopped))
    .toBe(true);
  await expect(page.locator("video")).toHaveCount(0);
});

test("mobile request scroll respects reduced motion and navigation exposes current page", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "event");
  await page.evaluate(() => {
    Element.prototype.scrollIntoView = function (options) {
      (window as any).lastScroll = options;
    };
  });
  await page
    .locator(".mobile-event-action")
    .getByRole("button", { name: "Request a seat", exact: false })
    .click();
  expect(await page.evaluate(() => (window as any).lastScroll)).toEqual({
    behavior: "auto",
    block: "start",
  });
  await page.getByRole("button", { name: "Discover", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Discover", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  await page
    .getByRole("button", { name: "My gatherings", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "My gatherings", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  await expect(
    page.getByRole("button", { name: "Discover", exact: true }),
  ).not.toHaveAttribute("aria-current", "page");
});

test("late camera denial does not put a stale error on a different page", async ({
  page,
}) => {
  await open(page, "scanner", "Mira", "host");
  await page.evaluate(() => {
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getUserMedia: () =>
          new Promise((_resolve, reject) => {
            (window as any).denyLateCamera = () =>
              reject(new DOMException("Denied", "NotAllowedError"));
          }),
      },
    });
  });
  await page.getByRole("button", { name: "Open camera scanner" }).click();
  await expect
    .poll(() => page.evaluate(() => typeof (window as any).denyLateCamera))
    .toBe("function");
  await page.getByRole("button", { name: "Discover", exact: true }).click();
  await page.evaluate(() => (window as any).denyLateCamera());
  await expect(page.locator(".notice")).toHaveCount(0);
  await expect(page.locator(".event-preview")).toHaveCount(seed.events.length);
});

test("skip link keeps the gathering deep link and moves focus without navigating", async ({
  page,
}) => {
  await open(page, "event");
  const route = new URL(page.url()).hash;
  await page.getByRole("link", { name: "Skip to content" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toBeFocused();
  await page.screenshot({ path: "test-results/mehfil-skip-focus.png" });
  await expect.poll(() => new URL(page.url()).hash).toBe(route);
  await expect(
    page.getByRole("heading", { name: seed.events[0].title, level: 1 }),
  ).toBeVisible();
  await page.reload();
  await expect(page.locator("main")).toHaveAttribute("data-ready", "true");
  await expect(
    page.getByRole("heading", { name: seed.events[0].title, level: 1 }),
  ).toBeVisible();
});

test("try a new profile starts with an unused fictional phone", async ({
  page,
}) => {
  await open(page, "account", "Mira", "host");
  await page.getByRole("button", { name: "Create another profile" }).click();
  await expect(page.getByLabel("Mobile number", { exact: true })).toHaveValue(
    "9000000006",
  );
  if (!(await page.getByLabel("Mobile number", { exact: true }).inputValue()))
    await page.getByLabel("Mobile number", { exact: true }).fill("9000000001");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Verification code").fill("123456");
  await page.getByRole("button", { name: "Verify code" }).click();
  await expect(
    page.getByRole("heading", { name: "Create your profile." }),
  ).toBeVisible();
});

test("new-profile shortcut skips registered numbers and disappears when none remain", async ({
  page,
}) => {
  await open(page, "account", "Mira", "host");
  await page.evaluate(() => {
    const auth = JSON.parse(localStorage.getItem("mehfil-demo-auth-v1")!);
    auth.profiles.push({
      ...auth.profiles[0],
      id: "extra6",
      phone: "9000000006",
    });
    localStorage.setItem("mehfil-demo-auth-v1", JSON.stringify(auth));
  });
  await page.reload();
  await page.getByRole("button", { name: "Create another profile" }).click();
  await expect(page.getByLabel("Mobile number", { exact: true })).toHaveValue(
    "9000000007",
  );

  await page.screenshot({ path: "test-results/mehfil-new-profile-phone.png" });
  await page.evaluate(() => {
    const auth = JSON.parse(localStorage.getItem("mehfil-demo-auth-v1")!);
    for (const n of [7, 8])
      auth.profiles.push({
        ...auth.profiles[0],
        id: "extra" + n,
        phone: "900000000" + n,
      });
    localStorage.setItem("mehfil-demo-auth-v1", JSON.stringify(auth));
  });
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Create another profile" }),
  ).toHaveCount(0);
  await expect(page.getByLabel("Switch account")).toBeVisible();
});

test("failed gathering persistence preserves the host draft and permits retry", async ({
  page,
}) => {
  await open(page, "create", "Mira", "host");
  await page.getByLabel("Gathering name").fill("Recoverable gathering");
  await page.getByLabel("Neighbourhood", { exact: true }).fill("Indiranagar");
  await page
    .getByRole("button", { name: "Choose gathering city", exact: true })
    .click();
  await page.getByLabel("Gathering city", { exact: true }).fill("Pune");
  await page
    .getByRole("option", { name: "Pune Maharashtra", exact: true })
    .click();
  await page.getByLabel("Date", { exact: true }).fill("2026-11-15");
  await page.getByLabel("Starts (IST)").fill("15:00");
  await page.getByLabel("Ends (IST)").fill("17:00");
  await page
    .getByLabel("The plan", { exact: true })
    .fill("A fictional gathering");
  await page.getByLabel("Meeting address").fill("Sample Lane");
  await page.getByLabel("House rules", { exact: true }).fill("Listen together");
  if (await page.getByLabel("Your age", { exact: false }).count())
    await page.getByLabel("Your age", { exact: false }).fill("25");
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    (window as any).restoreStorage = () => {
      Storage.prototype.setItem = original;
    };
    Storage.prototype.setItem = function (key, value) {
      if (key === "mehfil-demo-v1")
        throw new DOMException("Full", "QuotaExceededError");
      original.call(this, key, value);
    };
  });
  await page.getByRole("button", { name: "Create locally" }).click();
  await expect(page.getByLabel("Gathering name")).toHaveValue(
    "Recoverable gathering",
  );
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("mehfil-draft-Mira")!).title,
    ),
  ).toBe("Recoverable gathering");
  await expect(page.locator(".notice")).toContainText("could not be saved");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "test-results/mehfil-create-storage-retry.png",
    fullPage: true,
  });
  await page.evaluate(() => (window as any).restoreStorage());
  await page.getByRole("button", { name: "Create locally" }).click();
  await expect(page).toHaveURL(/view=dashboard/);
  await page.reload();
  await expect(
    page.getByLabel("Manage gathering", { exact: true }),
  ).toContainText("Recoverable gathering");
  expect(
    await page.evaluate(() => localStorage.getItem("mehfil-draft-Mira")),
  ).toBeNull();
});

test("reset removes saved demo data even when replacement writes are blocked", async ({
  page,
}) => {
  await open(page, "create", "Mira", "host");
  await page.getByLabel("Gathering name").fill("Reset this draft");
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("mehfil-demo-v1")!);
    s.events[0].title = "Old saved gathering";
    localStorage.setItem("mehfil-demo-v1", JSON.stringify(s));
  });
  await page.reload();
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("Blocked", "QuotaExceededError");
    };
  });
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Reset activity" }).click();
  expect(
    await page.evaluate(() => localStorage.getItem("mehfil-demo-v1")),
  ).toBeNull();
  expect(
    await page.evaluate(() => localStorage.getItem("mehfil-demo-auth-v1")),
  ).toBeNull();
  expect(
    await page.evaluate(() => localStorage.getItem("mehfil-draft-Mira")),
  ).toBeNull();
  await page.reload();
  await expect(page.locator(".event-preview").first()).toContainText(
    seed.events[0].title,
  );
  await page.getByRole("button", { name: "Profile", exact: true }).click();
  await expect(page.getByLabel("Mobile number", { exact: true })).toBeVisible();
});

test("reset reports failure when browser storage cannot remove saved data", async ({
  page,
}) => {
  await open(page, "account", "Mira", "host");
  await page.evaluate(() => {
    const original = Storage.prototype.removeItem;
    Storage.prototype.removeItem = function (key) {
      if (key === "mehfil-demo-v1")
        throw new DOMException("Blocked", "SecurityError");
      original.call(this, key);
    };
  });
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Reset activity" }).click();
  await expect(page.locator(".notice")).toContainText("Reset did not finish");
  await expect(
    page.getByRole("heading", { name: "Hello, Mira.", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => localStorage.getItem("mehfil-demo-v1")),
  ).not.toBeNull();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "test-results/mehfil-reset-storage-failure.png",
  });
});

test("long fictional names and gathering text fit a narrow phone", async ({
  page,
}) => {
  await open(page, "discover", "Mira", "host");
  await page.evaluate(() => {
    const auth = JSON.parse(localStorage.getItem("mehfil-demo-auth-v1")!);
    auth.profiles.find((p: any) => p.id === "Mira").name = "M".repeat(60);
    localStorage.setItem("mehfil-demo-auth-v1", JSON.stringify(auth));
    const s = JSON.parse(localStorage.getItem("mehfil-demo-v1")!);
    s.events[0].title = "T".repeat(90);
    s.events[0].area = "A".repeat(60);
    s.requests[0].note = "N".repeat(500);
    localStorage.setItem("mehfil-demo-v1", JSON.stringify(s));
  });
  await page.setViewportSize({ width: 320, height: 740 });
  for (const view of ["discover", "event", "dashboard", "account"]) {
    await page.goto(`/#view=${view}&event=sunday-table&mode=host`);
    await page.reload();
    await expect(page.locator("main")).toHaveAttribute("data-ready", "true");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      view,
    ).toBeTruthy();
    expect(
      await page
        .locator(".header")
        .evaluate((el) => el.getBoundingClientRect().height),
    ).toBeLessThan(180);
    await page.screenshot({
      path: `test-results/mehfil-long-${view}.png`,
      fullPage: true,
    });
  }
});

test("manual check-in stops an open camera stream after success", async ({
  page,
}) => {
  await page.addInitScript(
    ({ seed }) => {
      localStorage.setItem(
        "mehfil-demo-v1",
        JSON.stringify({
          ...seed,
          requests: seed.requests.map((r) => ({ ...r, status: "approved" })),
        }),
      );
      Object.defineProperty(navigator, "mediaDevices", {
        value: {
          getUserMedia: async () => {
            const canvas = document.createElement("canvas");
            canvas.width = 640;
            canvas.height = 480;
            const ctx = canvas.getContext("2d")!;
            ctx.fillStyle = "white";
            ctx.fillRect(0, 0, 640, 480);
            const stream = canvas.captureStream(10);
            for (const track of stream.getTracks()) {
              const stop = track.stop.bind(track);
              track.stop = () => {
                (window as any).manualCameraStopped = true;
                stop();
              };
            }
            return stream;
          },
        },
      });
    },
    { seed },
  );
  await open(page, "scanner", "Mira", "host");
  await page.getByRole("button", { name: "Open camera scanner" }).click();
  await expect(page.locator("video")).toBeVisible();
  await page.getByLabel("Entry code", { exact: true }).fill("not-a-valid-pass");
  await page.getByRole("button", { name: "Validate & check in" }).click();
  await expect(page.locator(".notice")).toContainText("Pass is invalid");
  await expect(page.locator("video")).toBeVisible();
  await page.getByLabel("Entry code", { exact: true }).fill("sample-dev-token");
  await page.getByRole("button", { name: "Validate & check in" }).click();
  await expect(page.locator(".notice")).toContainText("Guest checked in");
  await expect
    .poll(() => page.evaluate(() => (window as any).manualCameraStopped))
    .toBe(true);
  await expect(page.locator("video")).toHaveCount(0);
});

test("host creation rejects whitespace-only address and house rules", async ({
  page,
}) => {
  await open(page, "create", "Mira", "host");
  await page.getByLabel("Gathering name").fill("Fictional meetup");
  await page.getByLabel("Neighbourhood", { exact: true }).fill("Indiranagar");
  await page
    .getByRole("button", { name: "Choose gathering city", exact: true })
    .click();
  await page.getByLabel("Gathering city", { exact: true }).fill("Pune");
  await page
    .getByRole("option", { name: "Pune Maharashtra", exact: true })
    .click();
  await page.getByLabel("Date", { exact: true }).fill("2026-11-15");
  await page.getByLabel("Starts (IST)").fill("15:00");
  await page.getByLabel("Ends (IST)").fill("17:00");
  await page
    .getByLabel("The plan", { exact: true })
    .fill("An afternoon together");
  await page.getByLabel("Meeting address").fill("   ");
  await page.getByLabel("House rules", { exact: true }).fill("   ");
  if (await page.getByLabel("Your age", { exact: false }).count())
    await page.getByLabel("Your age", { exact: false }).fill("25");
  await page.getByRole("button", { name: "Create locally" }).click();
  await expect(page.locator(".notice")).toContainText(
    "Enter a meeting address and house rules",
  );
  await page.getByLabel("Meeting address").fill("Sample Lane");
  await page.getByRole("button", { name: "Create locally" }).click();
  await expect(page.locator(".notice")).toContainText(
    "Enter a meeting address and house rules",
  );
  await page
    .getByLabel("House rules", { exact: true })
    .fill("Respect the space");
  await page.getByRole("button", { name: "Create locally" }).click();
  await expect(page).toHaveURL(/view=dashboard/);
});

test("leaving sign-in returns to discovery instead of a deferred join request", async ({
  page,
}) => {
  await page.goto("/#view=event&event=listening-room&mode=guest");
  await expect(page.locator("main")).toHaveAttribute("data-ready", "true");
  if (await page.getByLabel("Your age", { exact: false }).count())
    await page.getByLabel("Your age", { exact: false }).fill("25");
  await page
    .getByRole("button", { name: /^Request to join(?: for Rs [\d,]+)?$/ })
    .click();
  await expect(page.getByLabel("Mobile number", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Back to discovery" }).click();
  await expect(page.locator(".event-preview")).toHaveCount(seed.events.length);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  if (!(await page.getByLabel("Mobile number", { exact: true }).inputValue()))
    await page.getByLabel("Mobile number", { exact: true }).fill("9000000001");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Verification code").fill("123456");
  await page.getByRole("button", { name: "Verify code" }).click();
  await page.getByRole("button", { name: "Continue to gatherings" }).click();
  await expect(page.locator(".event-preview")).toHaveCount(seed.events.length);
});

test("quick browse dates filter actual gathering dates and retain category context", async ({
  page,
}) => {
  await open(page);
  const dates = page.getByRole("group", { name: "Quick date filters" });
  await dates.getByRole("button", { name: "Mon, 2 Nov", exact: true }).click();
  await expect(page.locator(".event-preview")).toHaveCount(1);
  await expect(page.locator(".event-preview")).toContainText(
    "Carrom after class",
  );
  await expect(page.getByLabel("Gathering date")).toHaveValue("2026-11-02");
  await expect(
    dates.getByRole("button", { name: "Mon, 2 Nov", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await dates.getByRole("button", { name: "Any date", exact: true }).click();
  await expect(page.locator(".event-preview")).toHaveCount(seed.events.length);
  await page
    .getByRole("group", { name: "Categories" })
    .getByRole("button", { name: "Music", exact: true })
    .click();
  await dates.getByRole("button", { name: "Sun, 1 Nov", exact: true }).click();
  await expect(page.locator(".event-preview")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Clear filters", exact: true })
    .click();
  await expect(page.locator(".event-preview")).toHaveCount(seed.events.length);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.screenshot({
      path: `test-results/mehfil-ui-browse-${width}.png`,
      fullPage: true,
    });
  }
  await page
    .getByRole("button", { name: "View One more round?", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Request a place", exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "test-results/mehfil-ui-detail-390.png",
    fullPage: true,
  });
});

test("my gatherings shows the next step with a real event photo and used-pass wording", async ({
  page,
}) => {
  await open(page, "plans", "Dev");
  await expect(page.locator(".gathering-plan")).toContainText(
    "Waiting for host approval",
  );
  await expect
    .poll(() =>
      page
        .locator(".plan-photo img")
        .evaluate((el: HTMLImageElement) => el.naturalWidth),
    )
    .toBeGreaterThan(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "test-results/mehfil-plans-pending-ui.png",
    fullPage: true,
  });
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("mehfil-demo-v1")!);
    s.requests[0].status = "approved";
    s.requests[0].checkedIn = true;
    localStorage.setItem("mehfil-demo-v1", JSON.stringify(s));
  });
  await page.reload();
  await expect(page.locator(".gathering-plan")).toContainText(
    "Checked in. Your room is still open",
  );
  await page.getByRole("button", { name: "Used pass", exact: false }).click();
  await expect(
    page.getByText("This pass has been used.", { exact: false }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "← Your gatherings", exact: true })
    .click();
  await page.screenshot({
    path: "test-results/mehfil-plans-used-ui.png",
    fullPage: true,
  });
});

test("featured gathering opens the real event and visual motion respects reduced motion", async ({
  page,
}) => {
  await open(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(
    await page
      .locator(".event-preview")
      .first()
      .evaluate((el) => getComputedStyle(el).transitionDuration),
  ).toBe("0s");
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({
      path: `test-results/mehfil-rich-browse-${width}.png`,
      fullPage: true,
    });
    await page.screenshot({
      path: `test-results/mehfil-rich-viewport-${width}.png`,
    });
  }
  await page
    .getByRole("button", { name: "View gathering", exact: false })
    .click();
  await expect(page.locator(".detail-title")).toHaveText(seed.events[0].title);
  await page.screenshot({
    path: "test-results/mehfil-rich-detail-1280.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Discover", exact: true }).click();
  await page
    .getByRole("button", {
      name: `Featured gathering: ${seed.events[0].title}`,
      exact: true,
    })
    .click();
  await expect(page.locator(".detail-title")).toHaveText(seed.events[0].title);
});

test("host studio summary keeps the selected gathering and scanner close to its guest list", async ({
  page,
}) => {
  await open(page, "dashboard", "Mira", "host");
  const summary = page.getByRole("region", { name: "Selected host gathering" });
  await expect(summary).toContainText(seed.events[0].title);
  await expect(summary).toContainText("8 guest capacity");
  await expect(summary.locator("img")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "test-results/mehfil-host-summary-phone.png",
    fullPage: true,
  });
  await summary
    .getByRole("button", { name: "Scan guest QR", exact: false })
    .click();
  await expect(page).toHaveURL(/view=scanner&event=sunday-table/);
  await expect(
    page.getByRole("button", { name: "Open camera scanner" }),
  ).toBeVisible();
});

test("mobile discovery leads with locality, interests and two-column photos without header overlap", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const city = await page.locator(".city-label").boundingBox();
  const account = await page.locator(".account-actions").boundingBox();
  const host = await page.locator(".header .mode").boundingBox();
  expect(city!.x + city!.width).toBeLessThanOrEqual(host!.x);
  expect(account!.y).toBeGreaterThanOrEqual(host!.y + host!.height);
  const cards = page.locator(".event-preview");
  const first = await cards.nth(0).boundingBox();
  const second = await cards.nth(1).boundingBox();
  expect(Math.abs(first!.y - second!.y)).toBeLessThan(1);
  expect(second!.x).toBeGreaterThan(first!.x + first!.width);
  expect(first!.y).toBeLessThan(600);
  await page.screenshot({ path: "test-results/mehfil-district-mobile.png" });
  await page.evaluate(() => scrollTo(0, 370));
  await page.screenshot({ path: "test-results/mehfil-district-cards.png" });
  await page
    .getByRole("button", { name: "View One more round?", exact: true })
    .click();
  await expect(page.locator(".detail-title")).toHaveText("One more round?");
  await page.screenshot({
    path: "test-results/mehfil-district-detail-phone.png",
    fullPage: true,
  });
});

test("mobile search stays within reach while browsing and clearing it keeps interest filters", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await page.evaluate(() => scrollTo(0, 450));
  const search = await page
    .getByLabel("Search gatherings", { exact: true })
    .boundingBox();
  expect(search!.y).toBeGreaterThanOrEqual(0);
  expect(search!.y).toBeLessThan(20);
  await page.screenshot({ path: "test-results/mehfil-sticky-search-phone.png" });
  await page.getByRole("button", { name: "Music", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Music", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page
    .getByLabel("Search gatherings", { exact: true })
    .fill("nothing-matches");
  await expect(page.locator(".event-preview")).toHaveCount(0);
  await page.getByRole("button", { name: "Clear search", exact: true }).click();
  await expect(
    page.getByLabel("Search gatherings", { exact: true }),
  ).toBeFocused();
  await expect(page.locator(".event-preview")).toHaveCount(2);
  await expect(page.locator(".event-preview").first()).toContainText(
    "Bring a song. Stay a while.",
  );
  await expect(
    page.getByRole("button", { name: "Music", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
});

test("realistic demo sign-in supports six code boxes, retry, resend and safe sample-only entry", async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#view=account");
  await expect(
    page.getByRole("heading", { name: "Welcome to Mehfil" }),
  ).toBeVisible();
  await page.getByLabel("Mobile number", { exact: true }).fill("123");
  if (!(await page.getByLabel("Mobile number", { exact: true }).inputValue()))
    await page.getByLabel("Mobile number", { exact: true }).fill("9000000001");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.locator(".auth-error")).toContainText(
    "Enter a 10-digit mobile number",
  );
  await page.getByLabel("Mobile number", { exact: true }).fill("9876543210");
  await page.screenshot({
    path: "test-results/mehfil-login-phone.png",
    fullPage: true,
  });
  if (!(await page.getByLabel("Mobile number", { exact: true }).inputValue()))
    await page.getByLabel("Mobile number", { exact: true }).fill("9000000001");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.locator(".otp-boxes span")).toHaveCount(6);
  await expect(
    page.getByLabel("Verification code", { exact: true }),
  ).toBeFocused();
  await expect(
    page.getByRole("button", { name: "Resend in 30s" }),
  ).toBeDisabled();
  await page.getByLabel("Verification code", { exact: true }).fill("000000");
  await page.getByRole("button", { name: "Verify code" }).click();
  await expect(page.locator(".auth-error")).toContainText(
    "That code isn't right",
  );
  await expect(
    page.getByLabel("Verification code", { exact: true }),
  ).toHaveAttribute("aria-invalid", "true");
  await page.screenshot({
    path: "test-results/mehfil-login-otp-error.png",
    fullPage: true,
  });

  await expect(
    page.getByRole("button", { name: "Resend code", exact: true }),
  ).toBeEnabled({ timeout: 35000 });
  await page.getByRole("button", { name: "Resend code", exact: true }).click();
  await expect(
    page.getByLabel("Verification code", { exact: true }),
  ).toHaveValue("");
  await page.getByLabel("Verification code", { exact: true }).fill("123456");
  await expect(page.locator(".otp-boxes")).toHaveText("123456");
  await page.screenshot({
    path: "test-results/mehfil-login-otp-phone.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Verify code" }).click();
  await expect(
    page.getByRole("heading", { name: "Your details" }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/mehfil-login-signup-phone.png",
    fullPage: true,
  });
  if (await page.getByLabel("Your age", { exact: false }).count())
    await page.getByLabel("Your age", { exact: false }).fill("25");
  if (!(await page.getByLabel("Display name").inputValue()))
    await page.getByLabel("Display name").fill("Alex");
  await page.getByLabel("Email address").fill("alex@gmail.com");
  await page.getByRole("button", { name: "Create profile" }).click();
  await expect(
    page.getByRole("heading", { name: "Hello, Alex." }),
  ).toBeVisible();
});

test("product copy avoids prototype labels on visible routes and keeps credits reachable", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const view of [
    "discover",
    "event",
    "plans",
    "dashboard",
    "create",
    "room",
    "pass",
    "scanner",
    "reviews",
    "notifications",
    "account",
  ]) {
    await open(page, view, "Mira", "host");
    const text = await page.locator("body").innerText();
    expect(text).not.toMatch(/\b(demo|fictional|prototype|mock|sample)\b/i);
  }
  await page.getByRole("button", { name: "Log out", exact: true }).click();
  await page.getByRole("button", { name: "Dismiss notification" }).click();
  await page.screenshot({
    path: "test-results/mehfil-product-login-phone.png",
    fullPage: true,
  });
  if (!(await page.getByLabel("Mobile number", { exact: true }).inputValue()))
    await page.getByLabel("Mobile number", { exact: true }).fill("9000000001");
  await page.getByRole("button", { name: "Continue", exact: false }).click();
  await page.getByLabel("Verification code", { exact: true }).fill("123456");
  await page.screenshot({
    path: "test-results/mehfil-product-otp-phone.png",
    fullPage: true,
  });
  expect(await page.locator("body").innerText()).not.toMatch(
    /\b(demo|fictional|prototype|mock|sample)\b/i,
  );
  await page.getByLabel("Verification code", { exact: true }).blur();
  await page.getByRole("button", { name: "Discover", exact: true }).click();
  await page.locator(".photo-credits summary").click();
  await expect(
    page.getByRole("link", { name: "Pexels licence" }),
  ).toBeVisible();
});

test("age restrictions belong to gatherings, not signup, and host choice survives a draft", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await expect(
    page.locator(".event-preview").filter({ hasText: "Bring a song." }),
  ).toContainText("18+ only");
  await page
    .getByRole("button", { name: "View One more round?", exact: true })
    .click();
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await page.goto("/#view=event&event=listening-room&mode=guest");
  await page.reload();
  await expect(page.getByLabel("Your age", { exact: false })).toBeVisible();
  await page.screenshot({
    path: "test-results/mehfil-age-event-phone.png",
    fullPage: true,
  });
  await open(page, "create", "Mira", "host");
  const toggle = page.getByRole("combobox", { name: "Age group", exact: true });
  await expect(toggle).toHaveValue("0");
  await toggle.selectOption("18");
  await page.reload();
  await expect(toggle).toHaveValue("18");
  await page.screenshot({
    path: "test-results/mehfil-age-host-phone.png",
    fullPage: true,
  });
  await open(page, "account", "Mira", "host");
  await page.getByRole("button", { name: "Log out", exact: true }).click();
  await expect(page.getByLabel("Date of birth (18+)")).toHaveCount(0);
});

test("host card uses current gathering facts without invented reviews or people", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "event");
  const card = page.getByRole("region", { name: "Meet your host" });
  await expect(
    card.getByRole("heading", { name: "Mira", exact: true }),
  ).toBeVisible();
  await expect(card).toContainText("1 gathering on Mehfil");
  await expect(card).toContainText("8 spots in this group");
  await expect(card).not.toContainText("5.0");
  await card.locator("summary").click();
  await card.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/mehfil-host-card-phone.png" });
  await card
    .getByRole("button", { name: "One more round?", exact: false })
    .click();
  await expect(page.locator(".detail-title")).toHaveText("One more round?");
});

test("updates explain the next step with the actual gathering and no invented activity", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "notifications");
  await expect(
    page.getByRole("heading", { name: "No updates yet." }),
  ).toBeVisible();
  await expect(page.locator(".update-card")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Explore gatherings", exact: false })
    .click();
  await expect(page.locator(".event-preview")).toHaveCount(seed.events.length);
  await open(page, "notifications", "Mira", "host");
  const update = page.locator(".update-card");
  await expect(update).toHaveCount(1);
  await expect(update).toContainText("A guest is waiting for your decision.");
  await expect(update.locator("img")).toHaveAttribute(
    "src",
    "/images/board-games.webp",
  );
  await page.screenshot({ path: "test-results/mehfil-updates-phone.png" });
  await update
    .getByRole("button", { name: "Review guest list", exact: false })
    .click();
  await expect(page.locator(".applicant")).toContainText("Dev");
});

test("active filters are removable independently and search normalizes spaces and includes interests", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await page
    .getByLabel("Search gatherings", { exact: true })
    .fill("  board games  ");
  await expect(page.locator(".event-preview")).toHaveCount(2);
  await expect(page.locator(".discovery > [role=status]")).toHaveText(
    "2 gatherings found.",
  );
  await page
    .getByLabel("Neighbourhood", { exact: true })
    .selectOption("Indiranagar");
  const active = page.getByRole("group", { name: "Active filters" });
  await expect(active).toContainText("board games");
  await expect(active).toContainText("Indiranagar");
  await page.screenshot({
    path: "test-results/mehfil-filters-phone.png",
    fullPage: true,
  });
  await active.getByRole("button", { name: "Remove search filter" }).click();
  await expect(
    page.getByLabel("Search gatherings", { exact: true }),
  ).toHaveValue("");
  await expect(page.getByLabel("Neighbourhood", { exact: true })).toHaveValue(
    "Indiranagar",
  );
  await active.getByRole("button", { name: "Reset all" }).click();
  await expect(active).toHaveCount(0);
  await expect(page.locator(".event-preview")).toHaveCount(seed.events.length);
  await expect(page.locator(".discovery > [role=status]")).toHaveText(
    `${seed.events.length} gatherings found.`,
  );
});

test("share gathering uses native share, preserves cancel, and exposes a copy fallback", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "event");
  await page.evaluate(() =>
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async (data: ShareData) => {
        (window as any).shared = data;
      },
    }),
  );
  await page.getByRole("button", { name: "Share gathering" }).click();
  const shared = await page.evaluate(() => (window as any).shared);
  expect(shared.url).toContain("/gathering/sunday-table/event/");
  expect(shared.url).not.toContain("token");
  await page.goto(shared.url);
  await expect(page.locator(".detail-title")).toHaveText("One more round?");
  await page.evaluate(() =>
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async () => {
        throw new DOMException("Cancelled", "AbortError");
      },
    }),
  );
  await page.getByRole("button", { name: "Share gathering" }).click();
  await expect(page.getByLabel("Link to share")).toHaveCount(0);
  await page.evaluate(() => {
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: undefined,
    });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async () => {
          throw Error("denied");
        },
      },
    });
  });
  await page.getByRole("button", { name: "Share gathering" }).click();
  await expect(page.getByLabel("Link to share")).toHaveValue(shared.url);
  await page.getByLabel("Link to share").focus();
  await page.screenshot({
    path: "test-results/mehfil-share-fallback-phone.png",
    fullPage: false,
  });
});

test("share room never carries private data or grants approval and has event metadata", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "room", "Mira", "host");
  await page.evaluate(() => {
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: undefined,
    });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          (window as any).copied = text;
        },
      },
    });
  });
  await page.getByRole("button", { name: "Share room" }).click();
  await expect(page.getByRole("status")).toContainText("Room link copied");
  const url = await page.evaluate(() => (window as any).copied);
  expect(url).toContain("/gathering/sunday-table/room/");
  expect(url).not.toMatch(/token|Maple|Mira/);
  await page.getByRole("button", { name: "Dismiss notification" }).click();
  await page.screenshot({
    path: "test-results/mehfil-share-room-phone.png",
    fullPage: false,
  });
  const response = await request.get(url);
  expect(response.ok()).toBe(true);
  const html = await response.text();
  expect(html).toContain(
    'property="og:title" content="One more round? | Mehfil"',
  );
  expect(html).toContain('property="og:image"');
  expect(html).not.toContain("12 Maple Lane");
  await account(page, "You");
  await page.goto(url);
  await expect(
    page.getByRole("heading", { name: "This room is private." }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Share room" })).toHaveCount(0);
  const unknown = await request.get("/gathering/unknown/room/");
  expect(unknown.status()).toBe(404);
});

test("full gathering explains capacity and offers recovery instead of a dead request form", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "event");
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("mehfil-demo-v1")!);
    s.events[0].capacity = 2;
    s.requests[0].status = "approved";
    s.requests.push({
      ...s.requests[0],
      id: "full-extra",
      user: "Neha",
      token: "full-extra-token",
    });
    localStorage.setItem("mehfil-demo-v1", JSON.stringify(s));
  });
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "This gathering is full" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /^Request to join(?: for Rs [\d,]+)?$/ }),
  ).toHaveCount(0);
  await page.locator(".join-panel").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/mehfil-full-phone.png" });
  await page.getByRole("button", { name: "Find another gathering" }).click();
  await expect(
    page.getByRole("heading", { name: "Find your kind of plan" }),
  ).toBeVisible();
});

test("phone paste accepts country-prefixed format and request CTA moves keyboard focus", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "event");
  await page.getByRole("button", { name: "Request a seat" }).click();
  await expect(page.locator("#join-request")).toBeFocused();
  await open(page, "account");
  await page.getByRole("button", { name: "Log out", exact: true }).click();
  await page.getByLabel("Mobile number", { exact: true }).evaluate((el) => {
    const data = new DataTransfer();
    data.setData("text", "+91 90000 00001");
    el.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  await expect(page.getByLabel("Mobile number", { exact: true })).toHaveValue(
    "9000000001",
  );
  await page.getByRole("button", { name: "Continue", exact: false }).click();
  await expect(page.getByLabel("Verification code")).toHaveAttribute(
    "autocomplete",
    "one-time-code",
  );
});

test("copy audit keeps direct labels, no duplicate full-state actions, and logical search focus order", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await expect(page).toHaveTitle("Gatherings everywhere | Mehfil");
  await page.getByLabel("Search gatherings", { exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Neighbourhood", { exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(
    page.getByLabel("Gathering date", { exact: true }),
  ).toBeFocused();
  for (let n = 0; n < 5; n++) {
    await page.keyboard.press("Tab");
    if (
      await page
        .getByRole("button", { name: "All gatherings", exact: true })
        .evaluate((el) => el === document.activeElement)
    )
      break;
  }
  await expect(
    page.getByRole("button", { name: "All gatherings", exact: true }),
  ).toBeFocused();
  await page
    .getByRole("button", { name: "View One more round?", exact: true })
    .click();
  await expect(page).toHaveTitle("One more round? | Mehfil");
  await expect(page.locator(".join-panel")).not.toContainText(
    "No payment needed",
  );
  await expect(
    page.getByText("REGISTRATION · HOST APPROVAL", { exact: true }),
  ).toHaveCount(0);
  await page.screenshot({
    path: "test-results/mehfil-audit-detail-phone.png",
    fullPage: true,
  });
  await open(page);
  await page.screenshot({ path: "test-results/mehfil-audit-feed-phone.png" });
});

test("nearby feed requests location, filters within radius, keeps coordinates private and supports any city", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 19.073, longitude: 72.883 });
  await page.goto("/");
  await expect(page.locator(".event-preview")).toHaveCount(1);
  await expect(page.locator(".event-preview")).toContainText("Bandra, Mumbai");
  await expect(page.locator(".event-preview")).toContainText(
    "About 0 km to city centre",
  );
  await expect(page.locator(".feature-hero")).toHaveCount(0);
  const saved = await page.evaluate(() => JSON.stringify(localStorage));
  expect(saved).not.toContain("19.073");
  expect(saved).not.toContain("72.883");
  await page.screenshot({ path: "test-results/mehfil-nearby-phone.png" });
  await page.getByRole("button", { name: "Choose city", exact: true }).click();
  await page.getByLabel("City", { exact: true }).fill("Tokyo");
  await expect(
    page.getByText("No Indian cities match. Try another spelling."),
  ).toBeVisible();
  await page.getByLabel("City", { exact: true }).fill("Hyderabad");
  await page
    .getByRole("option", { name: "Hyderabad Telangana", exact: true })
    .click();
  await expect(page.locator(".event-preview")).toHaveCount(1);
  await expect(page.locator(".event-preview")).toContainText("Banjara Hills");
  await page.getByLabel("Show all cities").click();
  await expect(page.locator(".event-preview")).toHaveCount(seed.events.length);
});

test("denied location offers manual city without blocking browse or sharing a location", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "geolocation", {
      value: { getCurrentPosition: (_ok: any, fail: any) => fail({ code: 1 }) },
    }),
  );
  await page.goto("/");
  await expect(
    page.getByText("Enter a city above to find gatherings."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Choose city", exact: true }).click();
  await page.getByLabel("City", { exact: true }).fill("Mumbai");
  await page
    .getByRole("option", { name: "Mumbai Maharashtra", exact: true })
    .click();
  await expect(page.locator(".event-preview")).toHaveCount(1);
  await page.screenshot({ path: "test-results/mehfil-city-phone.png" });
  await page
    .getByRole("button", {
      name: "View Bring a song. Stay a while.",
      exact: true,
    })
    .click();
  await expect(page.locator(".facts")).toContainText("Bandra, Mumbai");
  await expect(page.locator(".facts")).not.toContainText("Garden Road");
});

test("distance selector narrows nearby results, expands empty state and sorts anywhere nearest first", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 19.16, longitude: 72.883 });
  await page.goto("/");
  await expect(page.locator(".event-preview")).toHaveCount(1);
  await page.getByLabel("Search distance").selectOption("5");
  await expect(page.locator(".event-preview")).toHaveCount(0);
  await expect(
    page.getByText("Increase the distance or change your filters."),
  ).toBeVisible();
  await page.screenshot({ path: "test-results/mehfil-radius-empty-phone.png" });
  await page
    .getByRole("button", { name: "Search anywhere", exact: true })
    .click();
  await expect(page.getByLabel("Search distance")).toHaveValue("anywhere");
  await expect(page.locator(".event-preview")).toHaveCount(seed.events.length);
  await expect(page.locator(".event-preview").first()).toContainText(
    "Bandra, Mumbai",
  );
  await page.getByLabel("Search distance").selectOption("10");
  await expect(page.locator(".event-preview")).toHaveCount(1);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: "test-results/mehfil-radius-phone.png" });
});

test("purposeful route and success motion is short and fully disabled with reduced motion", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page
    .getByRole("button", { name: "View One more round?", exact: true })
    .click();
  const duration = await page
    .locator("main")
    .evaluate((el) =>
      el.getAnimations().map((a) => a.effect?.getTiming().duration),
    );
  expect(duration.every((d) => d === 160)).toBe(true);
  await page.getByRole("button", { name: "Request a seat" }).click();
  if (await page.getByLabel("Your age", { exact: false }).count())
    await page.getByLabel("Your age", { exact: false }).fill("25");
  await page
    .getByRole("button", { name: /^Request to join(?: for Rs [\d,]+)?$/ })
    .click();
  await expect(page.locator(".notice")).toContainText("Join request sent");
  await expect(page.locator(".notice")).toHaveCSS(
    "animation-duration",
    "0.16s",
  );
  await page.screenshot({ path: "test-results/mehfil-motion-success-phone.png" });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "Discover", exact: true }).click();
  expect(
    await page.locator("main").evaluate((el) => el.getAnimations().length),
  ).toBe(0);
  await expect(
    page.getByRole("button", { name: "Host studio", exact: true }),
  ).toHaveCSS("transition-duration", "0s");
});

test("host photo is cropped compressed saved with draft and removable without a fake stock fallback", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "create", "Mira", "host");
  await expect(
    page.getByText("Add a photo of your space or activity"),
  ).toBeVisible();
  const portrait = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 600;
    canvas.height = 1000;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#426c47";
    ctx.fillRect(0, 0, 600, 500);
    ctx.fillStyle = "#b38a5a";
    ctx.fillRect(0, 500, 600, 500);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await page.locator("input[type=file]").setInputFiles({
    name: "synthetic-portrait-crop-fixture.png",
    mimeType: "image/png",
    buffer: Buffer.from(portrait, "base64"),
  });
  const preview = page.getByAltText("Gathering photo preview");
  await expect(preview).toBeVisible();
  await expect(preview).toHaveAttribute("src", /^data:image\/jpeg;base64,/);
  const info = await preview.evaluate((el: HTMLImageElement) => ({
    width: el.naturalWidth,
    height: el.naturalHeight,
    length: el.src.length,
  }));
  expect(info.width).toBe(960);
  expect(info.height).toBe(720);
  expect(info.length).toBeLessThan(360000);
  const beforeCrop = await preview.getAttribute("src");
  await page.getByLabel("Adjust crop").fill("20");
  await expect(preview).not.toHaveAttribute("src", beforeCrop!);
  const cropped = await preview.getAttribute("src");
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("mehfil-draft-Mira") || "{}").photo,
      ),
    )
    .toBe(cropped);
  await page.screenshot({ path: "test-results/mehfil-photo-crop-phone.png" });
  await page.reload();
  await expect(preview).toBeVisible();
  await page.locator(".photo-upload").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/mehfil-photo-upload-phone.png" });
  await page.getByRole("button", { name: "Remove photo", exact: true }).click();
  await expect(preview).toHaveCount(0);
  await page.reload();
  await expect(preview).toHaveCount(0);
  await page
    .locator("input[type=file]")
    .evaluate((el) => el.removeAttribute("accept"));
  await page.locator("input[type=file]").setInputFiles({
    name: "bad.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("not a photo"),
  });
  await expect(page.locator(".photo-upload").getByRole("alert")).toContainText(
    "Choose a JPG, PNG or WebP",
  );
  await page
    .locator("input[type=file]")
    .setInputFiles("/home/sandbox/mehfil/public/images/vinyl.webp");
  await expect(preview).toBeVisible();
  await page
    .getByRole("button", { name: "Choose gathering city", exact: true })
    .click();
  await page.getByLabel("Gathering city", { exact: true }).fill("Pune");
  await page
    .getByRole("option", { name: "Pune Maharashtra", exact: true })
    .click();
  await page.getByLabel("Gathering name").fill("Living room records");
  await page.getByLabel("Neighbourhood", { exact: true }).fill("Koregaon Park");
  await page.getByLabel("Date", { exact: true }).fill("2026-11-15");
  await page.getByLabel("Starts (IST)").fill("15:00");
  await page.getByLabel("Ends (IST)").fill("17:00");
  await page.getByLabel("The plan", { exact: true }).fill("Bring a record");
  await page.getByLabel("Meeting address").fill("Fictional lane");
  await page
    .getByLabel("House rules", { exact: true })
    .fill("Respect neighbours");
  if (await page.getByLabel("Your age", { exact: false }).count())
    await page.getByLabel("Your age", { exact: false }).fill("25");
  await page.getByRole("button", { name: "Create locally" }).click();
  await expect(page.locator(".host-event-summary img")).toHaveAttribute(
    "src",
    /^data:image\/jpeg;base64,/,
  );
});

test("Indian city picker requires a listed choice, shows state and supports keyboard selection", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const city = page.getByRole("combobox", { name: "City", exact: true });
  await page.getByRole("button", { name: "Choose city", exact: true }).click();
  await city.fill("pun");
  await expect(
    page.getByRole("option", { name: "Pune Maharashtra", exact: true }),
  ).toBeVisible();
  const scan = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    scan.violations.map((v) => ({
      id: v.id,
      nodes: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
  await page.screenshot({ path: "test-results/mehfil-india-picker-phone.png" });
  await city.press("ArrowDown");
  await expect(
    page.getByRole("option", { name: "Pune Maharashtra", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await city.press("Enter");
  await expect(
    page.getByRole("button", { name: "Choose city", exact: true }),
  ).toContainText("Pune");
  await expect(page.locator(".event-preview")).toHaveCount(7);
  await open(page, "create", "Mira", "host");
  const field = page.getByRole("combobox", {
    name: "Gathering city",
    exact: true,
  });
  await page
    .getByRole("button", { name: "Choose gathering city", exact: true })
    .click();
  await field.fill("London");
  await expect(
    page.getByText("No Indian cities match. Try another spelling."),
  ).toBeVisible();
  expect(
    await page
      .getByLabel("Gathering city selection", { exact: true })
      .evaluate((el) => (el as HTMLInputElement).checkValidity()),
  ).toBe(false);
  await field.fill("Hyderabad");
  await page
    .getByRole("option", { name: "Hyderabad Telangana", exact: true })
    .click();
  expect(
    await page
      .getByLabel("Gathering city selection", { exact: true })
      .evaluate((el) => (el as HTMLInputElement).checkValidity()),
  ).toBe(true);
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Choose gathering city", exact: true }),
  ).toContainText("Hyderabad");
});

test("city search sheet restores focus, scrolls keyboard results and adapts to phone and desktop", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const trigger = page.getByRole("button", {
    name: "Choose city",
    exact: true,
  });
  await page.screenshot({
    path: "test-results/mehfil-city-new-header-phone.png",
  });
  await trigger.click();
  const sheet = page.getByRole("dialog", { name: "Choose your city" });
  await expect(sheet).toBeVisible();
  const input = page.getByRole("combobox", { name: "City", exact: true });
  await expect(input).toBeFocused();
  await expect(
    sheet.getByText("Popular cities", { exact: true }),
  ).toBeVisible();
  await expect(
    sheet.getByRole("button", { name: /Use my location/ }),
  ).toBeVisible();
  await page.waitForTimeout(200);
  await page.screenshot({ path: "test-results/mehfil-city-popular-phone.png" });
  await input.fill("Pune");
  await input.press("Escape");
  await expect(sheet).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await trigger.click();
  for (let i = 0; i < 12; i++) await input.press("ArrowDown");
  const last = sheet.getByRole("option").last();
  await expect(last).toHaveAttribute("aria-selected", "true");
  expect(
    await last.evaluate((el) => {
      const r = el.getBoundingClientRect(),
        p = el.closest(".city-results")!.getBoundingClientRect();
      return r.bottom <= p.bottom + 1 && r.top >= p.top - 1;
    }),
  ).toBe(true);
  await input.fill("ZZZZ");
  await expect(sheet.getByRole("status")).toContainText(
    "No Indian cities match",
  );
  await sheet
    .getByRole("button", { name: "Clear city search", exact: true })
    .click();
  await expect(input).toBeFocused();
  await expect(
    sheet.getByText("Popular cities", { exact: true }),
  ).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await sheet.evaluate((el) => getComputedStyle(el).animationName)).toBe(
    "none",
  );
  await sheet.getByRole("button", { name: "Close city picker" }).click();
  await page.setViewportSize({ width: 1280, height: 900 });
  await trigger.click();
  await input.fill("beng");
  await page.screenshot({ path: "test-results/mehfil-city-search-desktop.png" });
  await input.press("ArrowDown");
  await input.press("Enter");
  await expect(trigger).toContainText("Bengaluru");
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "create", "Mira", "host");
  await page
    .getByRole("button", { name: "Choose gathering city", exact: true })
    .click();
  await page
    .getByRole("combobox", { name: "Gathering city", exact: true })
    .fill("Hyderabad");
  await page
    .getByRole("option", { name: "Hyderabad Telangana", exact: true })
    .click();
  await page.screenshot({ path: "test-results/mehfil-host-city-phone.png" });
});

test("Gmail signup persists without house-rule consent gates and join stays one step", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/#view=account");
  await page.getByLabel("Mobile number", { exact: true }).fill("9123456789");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByLabel("Verification code", { exact: true }).fill("123456");
  await page.getByRole("button", { name: "Verify code", exact: true }).click();
  await expect(page.getByLabel("Email address")).toHaveValue("");
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await page.getByLabel("Display name").fill("Srinivas");
  await page.getByLabel("Email address").fill("srinivas@gmail.com");
  await page
    .getByRole("button", { name: "Create profile", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Hello, Srinivas." }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByText("srinivas@gmail.com", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await page.screenshot({
    path: "test-results/mehfil-gmail-profile-desktop.png",
  });
  await page.goto("/#view=event&event=sunday-table&mode=guest");
  await page.reload();
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await page
    .getByRole("button", {
      name: /^Request to join(?: for Rs [\d,]+)?$/,
      exact: true,
    })
    .click();
  await expect(page.locator(".status-line")).toBeVisible();
});

test("AIT-area Pune gatherings appear nearby with varied categories, spaces and guarded rooms", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 18.607, longitude: 73.875 });
  await page.goto("/");
  await expect(page.locator(".event-preview")).toHaveCount(7);
  await expect(page.locator(".event-preview").first()).toContainText(
    "Dighi, Pune",
  );
  await expect(page.locator(".event-preview").first()).toContainText(
    "4 spots left",
  );
  await page.getByLabel("Search distance").selectOption("5");
  await expect(page.locator(".event-preview")).toHaveCount(4);
  await page.getByLabel("Search distance").selectOption("10");
  await expect(page.locator(".event-preview")).toHaveCount(7);
  await page.screenshot({
    path: "test-results/mehfil-ait-pune-phone.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Study & coding", exact: true })
    .click();
  await expect(page.locator(".event-preview")).toHaveCount(1);
  await expect(page.locator(".event-preview")).toContainText("Bring the bug");
  const share = await page.request.get("/gathering/dighi-code/room/");
  expect(await share.text()).toContain("Dighi, Pune, Maharashtra, India");
  await page.goto("/#view=room&event=dighi-code&mode=guest");
  await expect(page.locator("body")).not.toContainText("pune-guest");
});

test("open gathering joins instantly while host conditions and visible introductions stay clear", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "event");
  await expect(
    page.getByLabel("Tell the host about yourself", { exact: false }),
  ).toBeVisible();
  await page
    .getByLabel("Tell the host about yourself", { exact: false })
    .fill("I like carrom and meeting neighbours.");
  await page
    .getByRole("button", {
      name: /^Request to join(?: for Rs [\d,]+)?$/,
      exact: true,
    })
    .click();
  await account(page, "Mira");
  await page.goto("/#view=dashboard&event=sunday-table&mode=host");
  await page.reload();
  await expect(
    page.locator(".applicant").filter({ hasText: "Aanya" }),
  ).toContainText("I like carrom and meeting neighbours.");
  await open(page, "event");
  await page.goto("/#view=event&event=vishrantwadi-chai&mode=guest");
  await page.reload();
  await expect(page.locator(".join-conditions")).toContainText("Open to all");
  await page
    .getByRole("button", { name: /^Join(?: for Rs [\d,]+)?$/, exact: true })
    .first()
    .click();
  await expect(page.locator(".status-line")).toContainText("You're in");
  await page
    .getByRole("button", { name: "Open room", exact: false })
    .first()
    .click();
  await expect(page.getByLabel("Message to the room")).toBeVisible();
  await page.screenshot({ path: "test-results/mehfil-open-room-phone.png" });
  await open(page, "create", "Mira", "host");
  await page
    .getByRole("combobox", { name: "Age group", exact: true })
    .selectOption("21");
  await page
    .getByRole("combobox", { name: "Students only", exact: true })
    .selectOption("yes");
  await page
    .getByRole("combobox", { name: "Joining mode", exact: true })
    .selectOption("open");
  await page.reload();
  await expect(
    page.getByRole("combobox", { name: "Age group", exact: true }),
  ).toHaveValue("21");
  await expect(
    page.getByRole("combobox", { name: "Students only", exact: true }),
  ).toHaveValue("yes");
  await page
    .getByRole("group", { name: "Who can join", exact: true })
    .scrollIntoViewIfNeeded();
  await page.screenshot({
    path: "test-results/mehfil-host-conditions-phone.png",
  });
});

test("every Pune activity has a distinct licensed local photograph and matching share crop", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 18.607, longitude: 73.875 });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator(".event-preview")).toHaveCount(7);
  const rail = page.locator(".discovery .category-tabs");
  expect(
    await rail.evaluate((el) => el.scrollWidth > el.clientWidth),
  ).toBeTruthy();
  await page.getByRole("button", { name: "Chess", exact: true }).click();
  await expect(page.locator(".event-preview")).toHaveCount(1);
  await page
    .getByRole("button", { name: "All gatherings", exact: true })
    .click();
  await rail.evaluate((el) => el.scrollTo(0, 0));
  const sources = await page
    .locator(".event-preview .photo-art img")
    .evaluateAll((images) =>
      images.map((image) => (image as HTMLImageElement).getAttribute("src")),
    );
  expect(new Set(sources).size).toBe(7);
  for (const src of sources) {
    expect(src).toMatch(/^\/images\/pune-.*\.webp$/);
    expect((await page.request.get(src!)).ok()).toBeTruthy();
  }
  const { punePhotos } = await import("../lib/reference-photos");
  for (const [id, photo] of Object.entries(punePhotos)) {
    const response = await page.request.get(`/gathering/${id}/event/`);
    expect(await response.text()).toContain(`/share/${photo.file}.jpg`);
    expect(
      (await page.request.get(`/share/${photo.file}.jpg`)).ok(),
    ).toBeTruthy();
  }
  await page
    .locator(".photo-art img")
    .first()
    .evaluate((image) => (image as HTMLImageElement).decode());
  await page.screenshot({
    path: "test-results/mehfil-distinct-pune-phone.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.screenshot({
    path: "test-results/mehfil-distinct-pune-desktop.png",
    fullPage: true,
  });
});

test("host-created open conditions survive publishing and reject ineligible joins", async ({
  page,
}) => {
  await open(page, "create", "Mira", "host");
  await page.getByLabel("Gathering name").fill("Campus chess circle");
  await page
    .getByRole("combobox", { name: "Free or paid", exact: true })
    .selectOption("paid");
  await page.getByLabel("Price per person (INR)").fill("175");
  await page
    .getByLabel("What's included", { exact: false })
    .fill("Shared chess sets");
  await page.getByLabel("Neighbourhood", { exact: true }).fill("Dighi");
  await page
    .getByRole("button", { name: "Choose gathering city", exact: true })
    .click();
  await page.getByLabel("Gathering city", { exact: true }).fill("Pune");
  await page
    .getByRole("option", { name: "Pune Maharashtra", exact: true })
    .click();
  await page.getByLabel("Date", { exact: true }).fill("2026-11-15");
  await page.getByLabel("Starts (IST)").fill("15:00");
  await page.getByLabel("Ends (IST)").fill("17:00");
  await page
    .getByLabel("The plan", { exact: true })
    .fill("Bring your chess questions");
  await page.getByLabel("Meeting address").fill("Fictional Dighi lane");
  await page.getByLabel("House rules", { exact: true }).fill("Be respectful");
  await page
    .getByRole("combobox", { name: "Joining mode", exact: true })
    .selectOption("open");
  await page
    .getByRole("combobox", { name: "Age group", exact: true })
    .selectOption("21");
  for (const label of [
    "Students only",
    "Women only",
    "Completed profile required",
    "Friends welcome",
  ]) {
    await page
      .getByRole("combobox", { name: label, exact: true })
      .selectOption("yes");
  }
  await page
    .getByLabel("Joining note", { exact: false })
    .fill("Tell us what you want to practise");
  await page.getByRole("button", { name: "Create locally" }).click();
  await expect(page.getByRole("status")).toContainText("Gathering created");
  await page.setViewportSize({ width: 390, height: 844 });
  const id = new URLSearchParams(new URL(page.url()).hash.slice(1)).get(
    "event",
  )!;
  await account(page, "You");
  await page.goto(`/#view=event&event=${id}&mode=guest`);
  await page.reload();
  await expect(page.locator(".registration-price")).toHaveText("Rs 175");
  await expect(page.locator(".payment-note")).toContainText(
    "Shared chess sets",
  );
  await expect(page.locator(".join-conditions")).toContainText("21+ only");
  await expect(page.locator(".age-badge")).toHaveText("21+ only");
  await expect(page.locator(".join-conditions")).toContainText(
    "Friends welcome",
  );
  await page.getByLabel("Your age", { exact: false }).fill("20");
  await page.getByLabel("Are you a student?").selectOption("yes");
  await page
    .getByLabel("Do you meet the women-only condition?")
    .selectOption("yes");
  await page
    .getByLabel("Response to the host's note")
    .fill("Opening moves " + "y".repeat(135));
  await page
    .getByRole("button", { name: /^Join(?: for Rs [\d,]+)?$/, exact: true })
    .first()
    .click();
  await expect(page.locator(".status-line")).toHaveCount(0);
  await page.getByLabel("Your age", { exact: false }).fill("25");
  await page.getByLabel("Are you a student?").selectOption("no");
  await page
    .getByRole("button", { name: /^Join(?: for Rs [\d,]+)?$/, exact: true })
    .first()
    .click();
  await expect(page.getByRole("status")).toContainText("for students");
  await page.getByLabel("Are you a student?").selectOption("yes");
  await page
    .getByLabel("Tell the host about yourself", { exact: false })
    .fill("I am learning chess. " + "x".repeat(279));
  await page
    .getByRole("button", { name: /^Join(?: for Rs [\d,]+)?$/, exact: true })
    .first()
    .click();
  await expect(page.locator(".status-line")).toContainText("You're in");
  await page.screenshot({
    path: "test-results/mehfil-instant-joined-phone.png",
    fullPage: true,
  });
  await account(page, "Mira");
  await page.goto(`/#view=dashboard&event=${id}&mode=host`);
  await page.reload();
  await expect(
    page.locator(".applicant").filter({ hasText: "Aanya" }),
  ).toContainText("Opening moves");
  await expect(
    page.locator(".applicant").filter({ hasText: "Aanya" }),
  ).toContainText("I am learning chess.");
  await expect(
    page.locator(".applicant").filter({ hasText: "Aanya" }),
  ).toContainText("y".repeat(135));
  await account(page, "You");
  await page.goto(`/#view=event&event=${id}&mode=guest`);
  await page.reload();
  page.once("dialog", (dialog) => dialog.accept());
  await page
    .getByRole("button", { name: "Leave gathering", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "You left the gathering",
  );
  await expect(
    page
      .getByRole("button", { name: /^Join(?: for Rs [\d,]+)?$/, exact: true })
      .first(),
  ).toBeVisible();
});

test("paid open gathering shows host collection without taking payment details", async ({
  page,
}) => {
  await open(page);
  await page.goto("/#view=event&event=bhosari-badminton&mode=guest");
  await page.reload();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".registration-price")).toHaveText("Rs 350");
  await expect(page.locator(".payment-note")).toContainText(
    "Nothing is charged here",
  );
  await expect(page.getByLabel(/card number|upi id/i)).toHaveCount(0);
  await page
    .getByRole("button", { name: "Join for Rs 350", exact: true })
    .first()
    .click();
  await expect(page.locator(".status-line")).toContainText("You're in");
  expect(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("mehfil-demo-v1")!).requests.find(
          (r: any) => r.eventId === "bhosari-badminton" && r.user === "You",
        ).paymentStatus,
    ),
  ).toBe("pay-at-venue");
  await page
    .getByRole("button", { name: "Your entry pass", exact: true })
    .click();
  await expect(page.locator(".collection-status")).toContainText(
    "Rs 350 per person",
  );
  await expect(page.locator(".collection-status")).toContainText(
    "No online payment collected",
  );
  await expect(
    page.getByRole("navigation", { name: "Main navigation" }),
  ).toBeHidden();
  await page.screenshot({
    path: "test-results/mehfil-paid-detail-phone.png",
    fullPage: true,
  });
});

test("price choice controls fields and restores a paid draft without charging", async ({
  page,
}) => {
  await open(page, "create", "Mira", "host");
  await expect(page.getByLabel("Price per person (INR)")).toHaveCount(0);
  await page
    .getByRole("combobox", { name: "Free or paid", exact: true })
    .selectOption("paid");
  await page.getByLabel("Price per person (INR)").fill("225");
  await page
    .getByLabel("What's included", { exact: false })
    .fill("Shared materials");
  await page.reload();
  await expect(
    page.getByRole("combobox", { name: "Free or paid", exact: true }),
  ).toHaveValue("paid");
  await expect(page.getByLabel("Price per person (INR)")).toHaveValue("225");
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("group", { name: "Entry price", exact: true })
    .screenshot({ path: "test-results/mehfil-paid-draft-fields.png" });
  await expect(
    page.getByLabel("What's included", { exact: false }),
  ).toHaveValue("Shared materials");
  await page
    .getByRole("combobox", { name: "Free or paid", exact: true })
    .selectOption("free");
  await expect(page.getByLabel("Price per person (INR)")).toHaveCount(0);
  await page.reload();
  await expect(
    page.getByRole("combobox", { name: "Free or paid", exact: true }),
  ).toHaveValue("free");
  await expect(page.getByLabel("Price per person (INR)")).toHaveCount(0);
});

test("twenty-first local profile stays signed in after refresh", async ({
  page,
}) => {
  await open(page, "account");
  await page.evaluate((a) => {
    const profiles = structuredClone(a.profiles);
    while (profiles.length < 20) {
      const i = profiles.length;
      profiles.push({
        ...profiles[0],
        id: `extra-${i}`,
        phone: String(9100000000 + i),
        name: `Extra ${i}`,
        email: `extra${i}@example.com`,
      });
    }
    localStorage.setItem(
      "mehfil-demo-auth-v1",
      JSON.stringify({ profiles, activeId: null }),
    );
  }, initialAuth);
  await page.reload();
  await page.getByLabel("Mobile number", { exact: true }).fill("9888877776");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByLabel("Verification code", { exact: true }).fill("123456");
  await page.getByRole("button", { name: "Verify code", exact: true }).click();
  await page.getByLabel("Display name").fill("Local Twenty One");
  await page.getByLabel("Email address").fill("twentyone@gmail.com");
  await page
    .getByRole("button", { name: "Create profile", exact: true })
    .click();
  await expect(
    page.getByText("Hello, Local Twenty One.", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByText("Hello, Local Twenty One.", { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("mehfil-demo-auth-v1")!).profiles
          .length,
    ),
  ).toBe(21);
});

test("gathering limit keeps saved activity and the host draft across reload", async ({
  page,
}) => {
  await open(page, "create", "Mira", "host");
  await page.evaluate(
    ({ seed, auth }) => {
      const state = structuredClone(seed);
      for (let i = state.events.length; i < 200; i++)
        state.events.push({
          ...seed.events[0],
          id: `capacity-${i}`,
          city: "Pune",
        });
      localStorage.setItem("mehfil-demo-v1", JSON.stringify(state));
      localStorage.setItem(
        "mehfil-demo-auth-v1",
        JSON.stringify({ ...auth, activeId: "Mira" }),
      );
    },
    { seed, auth: initialAuth },
  );
  await page.reload();
  await expect(page.locator("main")).toHaveAttribute("data-ready", "true");
  await page.getByLabel("Gathering name").fill("Kept capacity draft");
  await page.getByLabel("Neighbourhood", { exact: true }).fill("Indiranagar");
  await page
    .getByRole("button", { name: "Choose gathering city", exact: true })
    .click();
  await page.getByLabel("Gathering city", { exact: true }).fill("Pune");
  await page
    .getByRole("option", { name: "Pune Maharashtra", exact: true })
    .click();
  await page.getByLabel("Date", { exact: true }).fill("2026-11-15");
  await page.getByLabel("Starts (IST)").fill("15:00");
  await page.getByLabel("Ends (IST)").fill("17:00");
  await page
    .getByLabel("The plan", { exact: true })
    .fill("A fictional capacity check");
  await page.getByLabel("Meeting address").fill("Sample Lane");
  await page.getByLabel("House rules", { exact: true }).fill("Listen together");
  await page.getByRole("button", { name: "Create locally" }).click();
  await expect(page.locator(".notice")).toContainText(
    "limit of 200 gatherings",
  );
  await page.setViewportSize({ width: 320, height: 640 });
  await page.screenshot({
    path: "test-results/mehfil-event-cap-notice.png",
    fullPage: true,
  });
  await expect(page).toHaveURL(/view=create/);
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("mehfil-demo-v1")!).events.length,
    ),
  ).toBe(200);
  await page.reload();
  await expect(page.getByLabel("Gathering name")).toHaveValue(
    "Kept capacity draft",
  );
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("mehfil-demo-v1")!).events.length,
    ),
  ).toBe(200);
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("mehfil-draft-Mira")!).title,
    ),
  ).toBe("Kept capacity draft");
});

test("room history limit keeps unsent text and reloadable activity", async ({
  page,
}) => {
  for (const collection of ["messages"] as const) {
    await open(
      page,
      "room",
      "Mira",
      "host",
    );
    await page.evaluate(
      ({ seed, collection }) => {
        const state = structuredClone(seed);
        if (collection === "messages")
          state.messages = Array.from({ length: 5000 }, (_, i) => ({
            id: `message-${i}`,
            eventId: "listening-room",
            user: "Arjun",
            text: "Local history",
          }));
        else
          state.reports = Array.from({ length: 1000 }, () => ({
            eventId: "sunday-table",
            user: "Mira",
            reason: "Local history",
          }));
        localStorage.setItem("mehfil-demo-v1", JSON.stringify(state));
      },
      { seed, collection },
    );
    await page.reload();
    await expect(page.locator("main")).toHaveAttribute("data-ready", "true");
    const input = page.getByLabel(
      collection === "messages" ? "Message to the room" : "What happened?",
    );
    await input.fill("Keep this unsaved text");
    await page
      .getByRole("button", {
        name: collection === "messages" ? "Send" : "Save report",
        exact: true,
      })
      .click();
    await expect(page.locator(".notice")).toContainText(
      "latest change was not saved",
    );
    await expect(input).toHaveValue("Keep this unsaved text");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({
      path: `test-results/mehfil-${collection}-limit.png`,
      fullPage: true,
    });
    const maximum = collection === "messages" ? 5000 : 1000;
    expect(
      await page.evaluate(
        (key) =>
          JSON.parse(localStorage.getItem("mehfil-demo-v1")!)[key].length,
        collection,
      ),
    ).toBe(maximum);
    await page.reload();
    await expect(page.locator("main")).toHaveAttribute("data-ready", "true");
    expect(
      await page.evaluate(
        (key) =>
          JSON.parse(localStorage.getItem("mehfil-demo-v1")!)[key].length,
        collection,
      ),
    ).toBe(maximum);
    await expect(
      page.getByText(
        "Could not load saved gathering data. Restoring the original gatherings.",
        { exact: true },
      ),
    ).toHaveCount(0);
  }
});

test("full older activity survives seed migration and repeated refresh", async ({
  page,
}) => {
  await open(page, "plans", "Mira", "host");
  await page.evaluate(
    ({ seed }) => {
      const state = structuredClone(seed);
      state.events = state.events.filter((e) => e.id !== "dighi-code");
      state.requests = state.requests.filter((r) => r.eventId !== "dighi-code");
      state.messages = state.messages.filter((m) => m.eventId !== "dighi-code");
      while (state.events.length < 200)
        state.events.push({
          ...seed.events[0],
          id: `old-${state.events.length}`,
          city: "Pune",
          title: "Preserved host gathering",
        });
      localStorage.setItem("mehfil-demo-v1", JSON.stringify(state));
    },
    { seed },
  );
  for (let i = 0; i < 2; i++) {
    await page.reload();
    await expect(page.locator("main")).toHaveAttribute("data-ready", "true");
    const saved = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("mehfil-demo-v1")!),
    );
    expect(saved.events).toHaveLength(200);
    expect(
      saved.events.some((e: { id: string }) => e.id === "dighi-code"),
    ).toBe(false);
    expect(saved.events.at(-1).title).toBe("Preserved host gathering");
    await expect(
      page.getByText(
        "Could not load saved gathering data. Restoring the original gatherings.",
        { exact: true },
      ),
    ).toHaveCount(0);
  }
});

test("switching host drafts does not reuse another host photo crop source", async ({
  page,
}) => {
  await open(page, "create", "Mira", "host");
  await page
    .locator("input[type=file]")
    .setInputFiles("/home/sandbox/mehfil/public/images/vinyl.webp");
  await expect(page.getByLabel("Adjust crop")).toBeVisible();
  const otherPhoto = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 960;
    canvas.height = 720;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#386748";
    context.fillRect(0, 0, 960, 720);
    const photo = canvas.toDataURL("image/jpeg");
    localStorage.setItem(
      "mehfil-draft-Arjun",
      JSON.stringify({ title: "Arjun photo draft", photo }),
    );
    return photo;
  });
  await page.evaluate(
    ({ auth }) => {
      localStorage.setItem(
        "mehfil-demo-auth-v1",
        JSON.stringify({ ...auth, activeId: "Arjun" }),
      );
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: "mehfil-demo-auth-v1",
          newValue: JSON.stringify({ ...auth, activeId: "Arjun" }),
        }),
      );
    },
    { auth: initialAuth },
  );
  await expect(page.getByLabel("Gathering name")).toHaveValue(
    "Arjun photo draft",
  );
  await expect(page.getByAltText("Gathering photo preview")).toHaveAttribute(
    "src",
    otherPhoto,
  );
  await expect(page.getByLabel("Adjust crop")).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".photo-upload").scrollIntoViewIfNeeded();
  await page.screenshot({
    path: "test-results/mehfil-photo-profile-isolation.png",
  });
});

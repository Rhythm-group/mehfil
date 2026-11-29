import { test, expect } from "@playwright/test";
import { initialAuth } from "../lib/auth";
for (const [width, height] of [
  [320, 740],
  [360, 800],
  [390, 844],
  [414, 896],
  [768, 1024],
  [1024, 768],
  [1440, 900],
  [844, 390],
]) {
  test(`layout audit all screens ${width}x${height}`, async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expect(page.locator("main")).toHaveAttribute("data-ready", "true");
    await page.evaluate(
      (a) =>
        localStorage.setItem(
          "mehfil-demo-auth-v1",
          JSON.stringify({ ...a, activeId: "Mira" }),
        ),
      initialAuth,
    );
    for (const view of [
      "discover",
      "event",
      "dashboard",
      "create",
      "room",
      "pass",
      "scanner",
        "plans",
      "account",
      "notifications",
    ]) {
      await page.goto(`/#view=${view}&event=sunday-table&mode=host`);
      await page.reload();
      await expect(page.locator("main")).toHaveAttribute("data-ready", "true");
      await page.addStyleTag({
        content: "*{animation:none!important;transition:none!important}",
      });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        `${view} viewport overflow`,
      ).toBeTruthy();
      const overflow = await page.locator("main").evaluate((main) =>
        Array.from(main.querySelectorAll("*"))
          .filter((el) => {
            if (
              el.closest(".category-tabs,.location-sheet") ||
              !(el instanceof HTMLElement)
            )
              return false;
            const r = el.getBoundingClientRect(),
              style = getComputedStyle(el);
            return (
              r.width > 0 &&
              r.height > 0 &&
              style.position !== "absolute" &&
              (r.left < -2 || r.right > innerWidth + 2)
            );
          })
          .map((el) => `${el.tagName}.${el.className}`)
          .slice(0, 6),
      );
      expect(overflow, `${view} clipped elements`).toEqual([]);
      if ([320, 390, 768, 1440, 844].includes(width))
        await page.screenshot({
          path: `test-results/layout-${width}-${view}.png`,
          fullPage: true,
        });
    }
    await page.goto("/");
    await page.reload();
    await page.getByRole("button", { name: "Choose city" }).first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    ).toBeTruthy();
    await page.screenshot({
      path: `test-results/layout-${width}-picker.png`,
      fullPage: true,
    });
  });
}
test("large fonts and reduced-height focused forms remain reachable", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 320, height: 480 });
  await page.goto("/");
  await expect(page.locator("main")).toHaveAttribute("data-ready", "true");
  await page.evaluate(
    (a) =>
      localStorage.setItem(
        "mehfil-demo-auth-v1",
        JSON.stringify({ ...a, activeId: "Mira" }),
      ),
    initialAuth,
  );
  for (const view of ["event", "create", "room", "account", "notifications"]) {
    await page.goto(`/#view=${view}&event=sunday-table&mode=host`);
    await page.reload();
    await page.addStyleTag({
      content:
        "html{font-size:24px}body{font-size:24px}input,textarea,select,button{font-size:20px!important}",
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      view,
    ).toBeTruthy();
    const field = page
      .locator("main input:not([type=hidden]),main textarea")
      .first();
    if (await field.count()) {
      await field.focus();
      await field.scrollIntoViewIfNeeded();
    }
    await page.screenshot({
      path: `test-results/layout-large-${view}.png`,
      fullPage: true,
    });
  }
});

test("every selected category ring fits inside its scrollport on phone and desktop", async ({
  page,
}) => {
  test.setTimeout(60000);
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await expect(page.locator("main")).toHaveAttribute("data-ready", "true");
    const rail = page.locator(".discovery .category-tabs");
    const buttons = rail.getByRole("button");
    for (let i = 0; i < (await buttons.count()); i++) {
      const button = buttons.nth(i);
      await button.click();
      await button.focus();
      await expect(button).toHaveAttribute("aria-pressed", "true");
      const bounds = await button.locator(".category-art").evaluate((el) => {
        const rail = el.closest(".category-tabs")!,
          a = el.getBoundingClientRect(),
          r = rail.getBoundingClientRect(),
          s = getComputedStyle(el),
          out = parseFloat(s.outlineWidth) + parseFloat(s.outlineOffset);
        return { top: a.top - out - r.top, bottom: r.bottom - a.bottom - out };
      });
      expect(bounds.top).toBeGreaterThanOrEqual(0);
      expect(bounds.bottom).toBeGreaterThanOrEqual(0);
    }
    await buttons.first().click();
    await rail.evaluate((el) => el.scrollTo(0, 0));
    await rail.screenshot({
      path: `test-results/category-ring-fixed-${width}.png`,
    });
  }
});

for (const width of [320, 390, 768, 1440])
  test(`guest states and long text layout ${width}`, async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width, height: width === 320 ? 480 : 844 });
    await page.goto("/");
    await expect(page.locator("main")).toHaveAttribute("data-ready", "true");
    await page.evaluate(
      (a) =>
        localStorage.setItem(
          "mehfil-demo-auth-v1",
          JSON.stringify({ ...a, activeId: "You" }),
        ),
      initialAuth,
    );
    await page.goto("/#view=event&event=bhosari-badminton&mode=guest");
    await page.reload();
    await page
      .getByLabel("Tell the host about yourself", { exact: false })
      .fill("x".repeat(300));
    await page
      .getByRole("button", { name: "Join for Rs 350", exact: true })
      .first()
      .click();
    await page
      .getByRole("button", { name: "Your entry pass", exact: true })
      .click();
    await expect(page.getByAltText("Entry QR code")).toBeVisible();
    await page.screenshot({
      path: `test-results/layout-guest-pass-${width}.png`,
      fullPage: true,
    });
    await page.goto("/#view=room&event=bhosari-badminton&mode=guest");
    await page.reload();
    await page.getByLabel("Message to the room").fill("longword".repeat(70));
    await page.getByRole("button", { name: "Send", exact: false }).click();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      "room long word",
    ).toBeTruthy();
    await page.screenshot({
      path: `test-results/layout-guest-room-${width}.png`,
      fullPage: true,
    });
    await page.goto("/");
    await page.reload();
    await page.getByLabel("Search gatherings").fill("zzzzzzzzzznotfound");
    await expect(page.getByText("No gatherings match just yet.")).toBeVisible();
    await page.screenshot({
      path: `test-results/layout-guest-empty-${width}.png`,
      fullPage: true,
    });
    await page.goto("/#view=event&event=missing&mode=guest");
    await page.reload();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      "missing event",
    ).toBeTruthy();
    await page.screenshot({
      path: `test-results/layout-guest-error-${width}.png`,
      fullPage: true,
    });
  });

test("status banner stays in flow without masking content and dismisses itself", async ({
  page,
}) => {
  test.setTimeout(45000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator("main")).toHaveAttribute("data-ready", "true");
  await page.evaluate(
    (a) =>
      localStorage.setItem(
        "mehfil-demo-auth-v1",
        JSON.stringify({ ...a, activeId: "You" }),
      ),
    initialAuth,
  );
  await page.goto("/#view=event&event=bhosari-badminton&mode=guest");
  await page.reload();
  await page
    .getByRole("button", { name: "Join for Rs 350", exact: true })
    .first()
    .click();
  const notice = page.getByRole("status");
  await expect(notice).toContainText("You're in");
  expect(await notice.evaluate((el) => getComputedStyle(el).position)).toBe(
    "relative",
  );
  await page.evaluate(() => scrollTo(0, 0));
  const bounds = await page.evaluate(() => ({
    notice: document.querySelector(".notice")!.getBoundingClientRect().bottom,
    main: document.querySelector("main")!.getBoundingClientRect().top,
  }));
  expect(bounds.notice).toBeLessThanOrEqual(bounds.main + 1);
  await page.screenshot({ path: "test-results/status-banner-flow-phone.png" });
  await expect(notice).toHaveCount(0, { timeout: 12000 });
});

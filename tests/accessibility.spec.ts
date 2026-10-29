import { test, expect } from "@playwright/test";
import { initialAuth } from "../lib/auth";
import AxeBuilder from "@axe-core/playwright";
test("WCAG A/AA automated scan and keyboard navigation on major views", async ({
  page,
}) => {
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
    "scanner",
    "plans",
    "account",
    "notifications",
  ]) {
    await page.goto(`/#view=${view}&event=sunday-table&mode=host`);
    await page.reload();
    await expect(page.locator("main")).toHaveAttribute("data-ready", "true");
    await expect(page.locator(".mode")).toContainText("Browse gatherings");
    await page
      .locator("main")
      .evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(
      result.violations.map((v) => ({
        id: v.id,
        description: v.description,
        nodes: v.nodes.map((n) => n.target),
      })),
      view,
    ).toEqual([]);
  }
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Skip to content" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toBeFocused();
});

test("approved guest pass and feedback form pass automated accessibility checks", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("main")).toHaveAttribute("data-ready", "true");
  await page.evaluate((a) => {
    localStorage.setItem(
      "mehfil-demo-auth-v1",
      JSON.stringify({ ...a, activeId: "You" }),
    );
    const s = JSON.parse(localStorage.getItem("mehfil-demo-v1")!);
    s.requests.push({
      id: "guest-axe",
      eventId: "sunday-table",
      user: "You",
      note: "Hello",
      status: "approved",
      token: "guest-axe-token",
      checkedIn: true,
    });
    localStorage.setItem("mehfil-demo-v1", JSON.stringify(s));
  }, initialAuth);
  for (const view of ["pass", "reviews"]) {
    await page.goto(`/#view=${view}&event=sunday-table&mode=guest`);
    await page.reload();
    await expect(page.locator("main")).toHaveAttribute("data-ready", "true");
    if (view === "reviews") {
      await page.locator(".demo-controls summary").click();
      await page.getByLabel("Gathering timeline").selectOption("after");
      await page.locator(".demo-controls summary").click();
      await expect(
        page.getByRole("combobox", { name: "Rating", exact: true }),
      ).toBeVisible();
    } else
      await expect(
        page.getByText("Already checked in", { exact: false }),
      ).toBeVisible();
    await page
      .locator("main")
      .evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(
      result.violations.map((v) => ({
        id: v.id,
        nodes: v.nodes.map((n) => n.target),
      })),
      view,
    ).toEqual([]);
  }
});

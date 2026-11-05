import { test, expect } from "@playwright/test";

test("Rough India Map with Pin renders on desktop without note or location card", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("http://localhost:3000", { waitUntil: "networkidle" });

  const discoveryPanel = page.locator(".discovery-panel");
  await expect(discoveryPanel).toBeVisible();
  await discoveryPanel.scrollIntoViewIfNeeded();

  // Verify handwriting note is removed
  const note = page.locator(".discovery-panel .note");
  await expect(note).toHaveCount(0);

  // Wait for RoughIndiaMapWithPin to render
  const mapWrap = page.locator(".rough-india-map-wrap");
  await expect(mapWrap).toBeVisible({ timeout: 10000 });

  // Verify location card is removed
  const locationCard = mapWrap.locator(".rough-india-map-card");
  await expect(locationCard).toHaveCount(0);

  // Verify the SVG paths rendered
  const paths = mapWrap.locator("svg path");
  const pathCount = await paths.count();
  expect(pathCount).toBeGreaterThan(50);

  // Verify pin is visible
  const pinSvg = mapWrap.locator("svg").nth(1);
  await expect(pinSvg).toBeVisible();
  const pinBox = await pinSvg.boundingBox();
  console.log("Pin Box default:", pinBox);

  // Take screenshot of clean enlarged map with pin
  await page.screenshot({
    path: "/home/dhiru/.gemini/antigravity/brain/0ff5bbd1-c479-4669-b179-ca82b72e4ffa/clean-india-map-desktop-pune.png",
  });

  // Select neighbourhood: Vishrantwadi to verify compact active filters tag
  const areaSelect = page.locator("#area");
  await areaSelect.selectOption("Vishrantwadi");
  await page.waitForTimeout(600);

  const activeFilters = page.locator(".active-filters");
  await expect(activeFilters).toBeVisible();
  await expect(activeFilters).toContainText("Vishrantwadi");

  const filterBtn = activeFilters.locator("button").first();
  const filterBtnBox = await filterBtn.boundingBox();
  console.log("Active filter button box:", filterBtnBox);
  expect(filterBtnBox?.width).toBeLessThan(250);

  await page.screenshot({
    path: "/home/dhiru/.gemini/antigravity/brain/0ff5bbd1-c479-4669-b179-ca82b72e4ffa/clean-active-filter-vishrantwadi.png",
  });

  // Select neighbourhood: Indiranagar
  await areaSelect.selectOption("Indiranagar");
  await page.waitForTimeout(700);

  const pinBoxIndiranagar = await pinSvg.boundingBox();
  console.log("Pin Box Indiranagar:", pinBoxIndiranagar);

  // Take screenshot of updated pin
  await page.screenshot({
    path: "/home/dhiru/.gemini/antigravity/brain/0ff5bbd1-c479-4669-b179-ca82b72e4ffa/clean-india-map-desktop-indiranagar.png",
  });
});

test("Rough India Map renders on mobile viewport cleanly", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://localhost:3000", { waitUntil: "networkidle" });

  const discoveryPanel = page.locator(".discovery-panel");
  await expect(discoveryPanel).toBeVisible();
  await discoveryPanel.scrollIntoViewIfNeeded();

  const mapWrap = page.locator(".rough-india-map-wrap");
  await expect(mapWrap).toBeVisible({ timeout: 10000 });

  // Verify card and note are removed
  await expect(page.locator(".discovery-panel .note")).toHaveCount(0);
  await expect(mapWrap.locator(".rough-india-map-card")).toHaveCount(0);

  await page.waitForTimeout(500);
  await page.screenshot({
    path: "/home/dhiru/.gemini/antigravity/brain/0ff5bbd1-c479-4669-b179-ca82b72e4ffa/clean-india-map-mobile-pune.png",
  });
});

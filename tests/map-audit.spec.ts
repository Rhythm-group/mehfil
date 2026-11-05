import { test, expect } from "@playwright/test";

test("Rough India Map with Pin renders and displays active location on desktop", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("http://localhost:3000", { waitUntil: "networkidle" });

  const discoveryPanel = page.locator(".discovery-panel");
  await expect(discoveryPanel).toBeVisible();
  await discoveryPanel.scrollIntoViewIfNeeded();

  // Wait for RoughIndiaMapWithPin to render
  const mapWrap = page.locator(".rough-india-map-wrap");
  await expect(mapWrap).toBeVisible({ timeout: 10000 });

  // Verify the SVG paths rendered
  const paths = mapWrap.locator("svg path");
  const pathCount = await paths.count();
  expect(pathCount).toBeGreaterThan(50);

  // Verify default selected location is Pune
  const locationCard = mapWrap.locator(".rough-india-map-card");
  await expect(locationCard).toBeVisible();
  await expect(locationCard).toContainText("Pune");
  await expect(locationCard).toContainText("MAHARASHTRA");

  const pinSvg = mapWrap.locator("svg").nth(1);
  const cardBox = await locationCard.boundingBox();
  const pinBox = await pinSvg.boundingBox();
  console.log("Card Box:", cardBox);
  console.log("Pin Box:", pinBox);

  // Take screenshot of default map
  await page.screenshot({
    path: "/home/dhiru/.gemini/antigravity/brain/0ff5bbd1-c479-4669-b179-ca82b72e4ffa/india-map-desktop-pune.png",
  });

  // Select a different neighbourhood: Indiranagar
  const areaSelect = page.locator("#area");
  await areaSelect.selectOption("Indiranagar");
  await page.waitForTimeout(700);

  // Verify location card reflects Indiranagar & KARNATAKA
  await expect(locationCard).toContainText("Indiranagar");
  await expect(locationCard).toContainText("KARNATAKA");

  // Take screenshot of updated pin
  await page.screenshot({
    path: "/home/dhiru/.gemini/antigravity/brain/0ff5bbd1-c479-4669-b179-ca82b72e4ffa/india-map-desktop-indiranagar.png",
  });
});

test("Rough India Map renders on mobile viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://localhost:3000", { waitUntil: "networkidle" });

  const discoveryPanel = page.locator(".discovery-panel");
  await expect(discoveryPanel).toBeVisible();
  await discoveryPanel.scrollIntoViewIfNeeded();

  const mapWrap = page.locator(".rough-india-map-wrap");
  await expect(mapWrap).toBeVisible({ timeout: 10000 });

  await page.waitForTimeout(500);
  await page.screenshot({
    path: "/home/dhiru/.gemini/antigravity/brain/0ff5bbd1-c479-4669-b179-ca82b72e4ffa/india-map-mobile-pune.png",
  });
});

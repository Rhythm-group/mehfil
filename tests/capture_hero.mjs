import { chromium } from "@playwright/test";

async function capture() {
  const browser = await chromium.launch({
    executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    args: ["--no-sandbox"],
  });

  const page = await browser.newPage();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("http://127.0.0.1:3000/");
  await page.waitForTimeout(1000);

  const hero = page.locator(".hero-scatter-container");
  await hero.screenshot({
    path: "C:\\Users\\Devpratap\\.gemini\\antigravity\\brain\\d922dceb-3c10-43cd-a088-fd37d78f655b\\hero-desktop-preview.png",
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await page.waitForTimeout(1000);
  await hero.screenshot({
    path: "C:\\Users\\Devpratap\\.gemini\\antigravity\\brain\\d922dceb-3c10-43cd-a088-fd37d78f655b\\hero-mobile-preview.png",
  });

  await browser.close();
  console.log("Screenshots captured successfully!");
}

capture().catch(console.error);


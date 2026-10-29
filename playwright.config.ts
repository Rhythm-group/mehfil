import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  testMatch: "*.spec.ts",
  workers: 1,
  use: {
    baseURL: process.env.TEST_URL || "http://127.0.0.1:3000",
    launchOptions: {
      executablePath: process.env.CHROME_BIN || "/usr/bin/google-chrome-stable",
      args: ["--no-sandbox"],
    },
  },
  webServer: process.env.TEST_URL
    ? undefined
    : {
        command: process.env.TEST_STATIC
          ? "python3 -m http.server 3000 --bind 127.0.0.1 --directory out"
          : "npm run dev",
        url: "http://127.0.0.1:3000",
        reuseExistingServer: false,
        env: { NEXT_TELEMETRY_DISABLED: "1" },
      },
});

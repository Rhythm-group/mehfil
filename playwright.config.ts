import { defineConfig } from "@playwright/test";
const testPort = Number(process.env.TEST_PORT || 3000);
export default defineConfig({
  testDir: "./tests",
  testMatch: "*.spec.ts",
  workers: 1,
  use: {
    baseURL: process.env.TEST_URL || `http://127.0.0.1:${testPort}`,
    launchOptions: {
      executablePath: process.env.CHROME_BIN || "/usr/bin/google-chrome-stable",
      args: ["--no-sandbox"],
    },
  },
  webServer: process.env.TEST_URL
    ? undefined
    : {
        command: `npm run dev -- --port ${testPort}`,
        url: `http://127.0.0.1:${testPort}`,
        reuseExistingServer: false,
        // The browser tests mock /api/v1, so the app gets placeholder Supabase keys and never reaches a real project.
        env: {
          NEXT_TELEMETRY_DISABLED: "1",
          NEXT_PUBLIC_SUPABASE_URL: "https://mock.supabase.co",
          NEXT_PUBLIC_SUPABASE_ANON_KEY: "mock-public-anon-key",
          SUPABASE_SERVICE_ROLE_KEY: "mock-service-key",
        },
      },
});

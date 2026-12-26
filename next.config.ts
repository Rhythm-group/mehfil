import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

const config: NextConfig = {
  devIndicators: false,
  trailingSlash: true,
  // Let phones on the same network open the dev server (e.g. http://192.168.1.20:3000). Without
  // this, Next blocks its dev scripts for any host but localhost and the app never becomes
  // interactive. Development only; it has no effect on production builds.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.*.*.*", "*.local"],
  // The service worker must never be served stale, or a fix to it could take days to reach phones.
  async headers() {
    return [{
      source: "/sw.js",
      headers: [
        { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        { key: "Content-Type", value: "application/javascript; charset=utf-8" },
      ],
    }];
  },
  experimental: {
    agentUpgrade: false,
  },
};

// Uploads source maps to Sentry during production builds so error stack traces point at the real
// source. Needs SENTRY_AUTH_TOKEN at build time (set it on Vercel, never commit it); without the
// token the upload is skipped and the build carries on. Browser source maps are removed from the
// output after upload, so they're never served publicly.
export default withSentryConfig(config, {
  org: "gather-f1",
  project: "mehfil",
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  telemetry: false,
  widenClientFileUpload: true,
  // Vercel bills an ISR write only when the page changed; keep Sentry from changing it every time.
  deterministicPrerenders: true,
});

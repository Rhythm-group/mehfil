import type { NextConfig } from "next";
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
export default config;

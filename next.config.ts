import type { NextConfig } from "next";
const config: NextConfig = {
  devIndicators: false,
  trailingSlash: true,
  // Let phones on the same network open the dev server (e.g. http://192.168.1.20:3000). Without
  // this, Next blocks its dev scripts for any host but localhost and the app never becomes
  // interactive. Development only; it has no effect on production builds.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.*.*.*", "*.local"],
  experimental: {
    agentUpgrade: false,
  },
};
export default config;

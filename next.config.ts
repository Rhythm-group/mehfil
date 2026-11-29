import type { NextConfig } from "next";
const config: NextConfig = {
  devIndicators: false,
  trailingSlash: true,
  experimental: {
    agentUpgrade: false,
  },
};
export default config;

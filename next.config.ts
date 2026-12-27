import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

function safeOrigin(value: string | undefined): URL | null {
  if (!value?.trim()) return null;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed : null;
  } catch {
    return null;
  }
}

function buildCsp() {
  const isDev = process.env.NODE_ENV === "development";
  const site = process.env.MEHFIL_SITE_URL?.trim();
  const upgradeInsecure = !isDev && (!site || site.startsWith("https://"));
  const supabase = safeOrigin(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const supabaseHttp = supabase ? [supabase.origin] : ["https://*.supabase.co"];
  const supabaseWs = supabase
    ? [`${supabase.protocol === "https:" ? "wss:" : "ws:"}//${supabase.host}`]
    : ["wss://*.supabase.co"];
  const sentry = safeOrigin(process.env.NEXT_PUBLIC_SENTRY_DSN);
  const hasMaps = Boolean(process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim());

  const directives = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}${hasMaps ? " https://maps.googleapis.com https://maps.gstatic.com" : ""}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    `img-src 'self' data: blob: ${supabaseHttp.join(" ")}${hasMaps ? " https://maps.googleapis.com https://maps.gstatic.com https://*.googleapis.com https://*.gstatic.com https://*.ggpht.com https://*.googleusercontent.com" : ""}`,
    "font-src 'self' https://fonts.gstatic.com",
    `connect-src 'self' ${supabaseHttp.join(" ")} ${supabaseWs.join(" ")} https://fonts.googleapis.com https://fonts.gstatic.com${hasMaps ? " https://maps.googleapis.com https://maps.gstatic.com" : ""}${sentry ? ` ${sentry.origin}` : ""}`,
    `frame-src ${hasMaps ? "https://www.google.com" : "'none'"}`,
    "media-src 'self' blob:",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(upgradeInsecure ? ["upgrade-insecure-requests"] : []),
  ];
  return directives.join("; ");
}

const config: NextConfig = {
  devIndicators: false,
  trailingSlash: true,
  poweredByHeader: false,
  // Let phones on the same network open the dev server (e.g. http://192.168.1.20:3000). Without
  // this, Next blocks its dev scripts for any host but localhost and the app never becomes
  // interactive. Development only; it has no effect on production builds.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.*.*.*", "*.local"],
  async headers() {
    const securityHeaders = [
      { key: "Content-Security-Policy", value: buildCsp() },
      { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      {
        key: "Permissions-Policy",
        value: "camera=(self), geolocation=(self), microphone=(), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=(), browsing-topics=()",
      },
    ];
    return [
      { source: "/:path*", headers: securityHeaders },
      // The service worker must never be served stale, or a fix to it could take days to reach phones.
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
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

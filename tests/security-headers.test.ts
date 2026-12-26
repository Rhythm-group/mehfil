import { test } from "node:test";
import assert from "node:assert/strict";
import nextConfig from "../next.config";

async function withEnv<T>(overrides: Record<string, string | undefined>, run: () => Promise<T> | T): Promise<T> {
  const env = process.env as Record<string, string | undefined>;
  const saved = Object.fromEntries(Object.keys(overrides).map((k) => [k, env[k]]));
  for (const [k, v] of Object.entries(overrides)) {
    if (v === undefined) delete env[k];
    else env[k] = v;
  }
  try {
    return await run();
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete env[k];
      else env[k] = v;
    }
  }
}

function headerMap(entries: Array<{ key: string; value: string }>) {
  return new Map(entries.map((entry) => [entry.key, entry.value]));
}

test("next.config disables X-Powered-By and sets security headers before /sw.js overrides", async () => {
  assert.equal(nextConfig.poweredByHeader, false);
  const rules = await nextConfig.headers!();
  assert.equal(rules[0].source, "/:path*");
  assert.equal(rules[1].source, "/sw.js");

  const global = headerMap(rules[0].headers);
  assert.equal(global.get("Strict-Transport-Security"), "max-age=63072000; includeSubDomains");
  assert.equal(global.get("X-Content-Type-Options"), "nosniff");
  assert.equal(global.get("X-Frame-Options"), "DENY");
  assert.equal(global.get("Referrer-Policy"), "strict-origin-when-cross-origin");
  const permissions = global.get("Permissions-Policy") || "";
  assert.match(permissions, /camera=\(self\)/);
  assert.match(permissions, /geolocation=\(self\)/);
  assert.match(permissions, /microphone=\(\)/);
  assert.match(permissions, /payment=\(\)/);
  assert.match(permissions, /usb=\(\)/);

  const sw = headerMap(rules[1].headers);
  assert.equal(sw.get("Cache-Control"), "no-cache, no-store, must-revalidate");
  assert.equal(sw.get("Content-Type"), "application/javascript; charset=utf-8");
});

test("CSP omits unsafe-eval in production, gates third-party origins, and handles HTTP dev", async () => {
  await withEnv(
    {
      NODE_ENV: "production",
      MEHFIL_SITE_URL: "https://mehfil.example",
      NEXT_PUBLIC_SUPABASE_URL: "https://proj.supabase.co",
      NEXT_PUBLIC_GOOGLE_MAPS_API_KEY: undefined,
      NEXT_PUBLIC_SENTRY_DSN: undefined,
    },
    async () => {
      const csp = headerMap((await nextConfig.headers!())[0].headers).get("Content-Security-Policy") || "";
      assert.ok(!csp.includes("'unsafe-eval'"), "production CSP must not allow unsafe-eval");
      assert.ok(csp.includes("upgrade-insecure-requests"));
      assert.ok(csp.includes("https://proj.supabase.co"));
      assert.ok(csp.includes("wss://proj.supabase.co"));
      assert.ok(!csp.includes("*.supabase.co"));
      assert.ok(!csp.includes("maps.googleapis.com"));
      assert.ok(csp.includes("frame-src 'none'"));
      assert.ok(csp.includes("frame-ancestors 'none'"));
      assert.ok(csp.includes("object-src 'none'"));
      assert.ok(csp.includes("base-uri 'self'"));
      assert.ok(csp.includes("form-action 'self'"));
      assert.ok(csp.includes("worker-src 'self'"));
    },
  );

  await withEnv(
    {
      NODE_ENV: "production",
      MEHFIL_SITE_URL: "http://127.0.0.1:3000",
      NEXT_PUBLIC_SUPABASE_URL: undefined,
      NEXT_PUBLIC_GOOGLE_MAPS_API_KEY: "test-maps-key",
      NEXT_PUBLIC_SENTRY_DSN: "https://public@o12345.ingest.us.sentry.io/1",
    },
    async () => {
      const csp = headerMap((await nextConfig.headers!())[0].headers).get("Content-Security-Policy") || "";
      assert.ok(!csp.includes("upgrade-insecure-requests"), "HTTP local start must not upgrade requests");
      assert.ok(csp.includes("https://*.supabase.co"));
      assert.ok(csp.includes("wss://*.supabase.co"));
      assert.ok(csp.includes("https://maps.googleapis.com"));
      assert.ok(csp.includes("frame-src https://www.google.com"));
      assert.ok(csp.includes("https://o12345.ingest.us.sentry.io"));
    },
  );

  await withEnv({ NODE_ENV: "development", MEHFIL_SITE_URL: undefined }, async () => {
    const csp = headerMap((await nextConfig.headers!())[0].headers).get("Content-Security-Policy") || "";
    assert.ok(csp.includes("'unsafe-eval'"), "dev CSP needs unsafe-eval for React dev tooling");
    assert.ok(!csp.includes("upgrade-insecure-requests"), "dev server runs over HTTP");
  });
});


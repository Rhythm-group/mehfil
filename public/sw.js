/*
 * Mehfil service worker.
 *
 * Keeps the app's own files on the phone so Mehfil opens without signal (at a venue, on the
 * metro). It never stores API responses: private data such as a saved entry pass is kept by the
 * app itself, for the signed-in person only, and cleared on sign-out.
 *
 * - /_next/static/*, fonts: cache first (their names change with every release).
 * - Pages: network first; the last copy of the page is used only when offline.
 * - /api/*: always the network.
 * - Push: shows notifications and opens the right screen when one is tapped.
 */
// Files in /icons/ are kept for good: when one changes, give it a new name.
const VERSION = "mehfil-v1";
const STATIC = `${VERSION}-static`;
const PAGES = `${VERSION}-pages`;
// A page to fall back to offline when the requested one was never opened: the app reads the
// address bar itself, so any app page can show any screen.
const SHELL = "/my-gatherings/";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(PAGES).then((cache) => cache.add(SHELL)).catch(() => undefined).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keep = new Set([STATIC, PAGES]);
    for (const name of await caches.keys()) if (!keep.has(name)) await caches.delete(name);
    await self.clients.claim();
  })());
});

// The page sends the files it loaded before this worker took over, so they are kept too.
self.addEventListener("message", (event) => {
  if (event.data?.type === "cache-urls" && Array.isArray(event.data.urls)) {
    event.waitUntil(caches.open(STATIC).then((cache) => Promise.all(
      event.data.urls.filter(isStatic).map((url) => cache.match(url).then((hit) => hit || cache.add(url)).catch(() => undefined)),
    )));
  }
});

function isStatic(url) {
  const { origin, pathname, hostname } = new URL(url, self.location.origin);
  return (origin === self.location.origin && (pathname.startsWith("/_next/static/") || pathname.startsWith("/icons/")))
    || hostname === "fonts.googleapis.com" || hostname === "fonts.gstatic.com";
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin === self.location.origin && url.pathname.startsWith("/api/")) return;

  if (isStatic(request.url)) {
    event.respondWith(caches.open(STATIC).then(async (cache) => {
      const hit = await cache.match(request);
      if (hit) return hit;
      const response = await fetch(request);
      if (response.ok || response.type === "opaque") cache.put(request, response.clone());
      return response;
    }));
    return;
  }

  if (request.mode === "navigate" && url.origin === self.location.origin) {
    event.respondWith((async () => {
      const cache = await caches.open(PAGES);
      try {
        const response = await fetch(request);
        if (response.ok) cache.put(request, response.clone());
        return response;
      } catch {
        return (await cache.match(request, { ignoreSearch: true })) || (await cache.match(SHELL))
          || new Response("<!doctype html><meta name=viewport content='width=device-width'><title>Offline</title><p style='font:16px system-ui;padding:24px'>You're offline. Open Mehfil once with signal and it will work offline next time.</p>",
            { headers: { "Content-Type": "text/html; charset=utf-8" } });
      }
    })());
  }
});

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { /* Ignore malformed pushes. */ }
  if (!data.title) return;
  event.waitUntil(self.registration.showNotification(data.title, {
    body: data.body || "",
    icon: "/icons/chairs-192.png",
    badge: "/icons/chairs-badge-96.png",
    tag: data.tag,
    data: { url: data.url || "/my-gatherings/" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/my-gatherings/", self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const open = windows.find((client) => new URL(client.url).origin === self.location.origin);
    if (open) { await open.focus(); return open.navigate(target); }
    return self.clients.openWindow(target);
  })());
});

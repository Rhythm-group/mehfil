import { livePost, liveRequest } from "@/lib/api/live";

const KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || "";

/** Phone notifications need a push key and a service worker, which runs only on the live site. */
export function pushAvailable() {
  return typeof window !== "undefined" && Boolean(KEY) && process.env.NODE_ENV === "production"
    && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

/** iPhone and iPad allow web notifications only for sites added to the Home Screen. */
export function needsHomeScreen() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return ios && !standalone;
}

export async function currentSubscription() {
  if (!pushAvailable()) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return registration ? registration.pushManager.getSubscription() : null;
}

export async function enablePush() {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error(permission === "denied"
      ? "Notifications are blocked for Mehfil. Allow them in your browser or phone settings, then try again."
      : "Notifications weren't allowed.");
  }
  await navigator.serviceWorker.register("/sw.js");
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: Uint8Array.from(atob(KEY.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)),
  });
  await livePost("/push/subscription", subscription.toJSON());
}

/** Turns notifications off for this phone; also used on sign-out so the next person doesn't get them. */
export async function disablePush() {
  const subscription = await currentSubscription().catch(() => null);
  if (!subscription) return;
  await liveRequest("/push/subscription", { method: "DELETE", body: JSON.stringify({ endpoint: subscription.endpoint }) }).catch(() => undefined);
  await subscription.unsubscribe().catch(() => undefined);
}

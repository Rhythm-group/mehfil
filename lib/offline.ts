import type { Profile } from "@/types/auth";
import type { Event, Request, State } from "@/types/domain";

/**
 * What the app keeps on this phone so a pass, the day's address and the door guest list open
 * without signal. Only the signed-in person's own upcoming gatherings are kept, they are dropped
 * the day after, and everything is removed on sign-out.
 */
const SNAPSHOT_KEY = "mehfil-offline-v1";
const QUEUE_KEY = "mehfil-checkin-queue-v1";

export type Snapshot = { savedAt: string; profile: Profile; events: Event[]; requests: Request[] };
export type QueuedCheckIn = { eventId: string; requestId: string; at: string };

function read<T>(key: string): T | null {
  try { const raw = window.localStorage.getItem(key); return raw ? JSON.parse(raw) as T : null; } catch { return null; }
}
function write(key: string, value: unknown) {
  try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* Storage full or blocked: offline copy unavailable. */ }
}
function remove(key: string) {
  try { window.localStorage.removeItem(key); } catch { /* Nothing stored. */ }
}

const dayBefore = (today: string) => new Date(Date.parse(`${today}T00:00:00Z`) - 86400_000).toISOString().slice(0, 10);

/** Keeps gatherings from yesterday on where the person is the host or has a confirmed place. */
export function saveSnapshot(state: State, profile: Profile, today: string) {
  const from = dayBefore(today);
  const confirmed = new Set(state.requests.filter((r) => r.user === profile.id && r.status === "approved").map((r) => r.eventId));
  const events = state.events.filter((e) => e.status !== "cancelled" && e.date >= from && (e.host === profile.id || confirmed.has(e.id)));
  const ids = new Set(events.map((e) => e.id));
  const requests = state.requests.filter((r) => ids.has(r.eventId) && r.status === "approved");
  write(SNAPSHOT_KEY, { savedAt: new Date().toISOString(), profile, events, requests } satisfies Snapshot);
}

/** The saved copy, without gatherings that are now in the past. */
export function loadSnapshot(today: string): Snapshot | null {
  const snapshot = read<Snapshot>(SNAPSHOT_KEY);
  if (!snapshot?.profile?.id) return null;
  const from = dayBefore(today);
  const events = snapshot.events.filter((e) => e.date >= from);
  const ids = new Set(events.map((e) => e.id));
  return { ...snapshot, events, requests: snapshot.requests.filter((r) => ids.has(r.eventId)) };
}

export function clearOfflineData() {
  remove(SNAPSHOT_KEY);
  remove(QUEUE_KEY);
}

/** True when a request failed because there was no connection, rather than a server answer. */
export const isNetworkError = (error: unknown) =>
  error instanceof TypeError || (typeof navigator !== "undefined" && navigator.onLine === false);

// ---------------------------------------------------------------------------
// Door check-ins made without signal, sent when the phone is back online.
// ---------------------------------------------------------------------------
export const queuedCheckIns = (): QueuedCheckIn[] => read<QueuedCheckIn[]>(QUEUE_KEY) || [];

export function queueCheckIn(item: QueuedCheckIn) {
  const queue = queuedCheckIns();
  if (!queue.some((q) => q.requestId === item.requestId)) write(QUEUE_KEY, [...queue, item]);
}

export function dropQueued(requestIds: string[]) {
  const done = new Set(requestIds);
  write(QUEUE_KEY, queuedCheckIns().filter((q) => !done.has(q.requestId)));
}

/** SHA-256 of a pass, as hex: how a host's phone checks a pass against the guest list offline. */
export async function passHash(pass: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(pass.trim()));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

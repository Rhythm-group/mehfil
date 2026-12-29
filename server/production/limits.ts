import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import type { NextRequest } from "next/server";
import { adminDb, ApiFailure, dbResult } from "./config";

/**
 * Limits on actions that could be repeated to harm others or run up costs. Undoing (unfollow,
 * unblock) is never limited. Checked and recorded in one database call (mehfil_take_action or
 * mehfil_take_keyed_action).
 */
const LIMITS = {
  report: { max: 10, seconds: 86_400, message: "You've sent several reports today. Our team reviews each one; for anything urgent, use Report a concern at the bottom of the page." },
  follow: { max: 60, seconds: 3_600, message: "You've followed a lot of hosts in the last hour. Try again a little later." },
  block: { max: 30, seconds: 3_600, message: "You've blocked a lot of people in the last hour. Try again a little later, or report a concern if someone is bothering you." },
  avatar: { max: 10, seconds: 3_600, message: "You've changed your photo several times in the last hour. Try again a little later." },
  cover: { max: 30, seconds: 86_400, message: "You've uploaded a lot of cover photos today. Try again tomorrow, or reuse one you've already added." },
  publish: { max: 20, seconds: 86_400, message: "You've published a lot of gatherings today. Try again tomorrow." },
  export: { max: 5, seconds: 3_600, message: "You've downloaded your data several times in the last hour. Try again a little later." },
  emailChange: { max: 5, seconds: 3_600, message: "You've changed your email several times in the last hour. Try again a little later." },
  emailVerify: { max: 5, seconds: 3_600, message: "We've sent several confirmation links in the last hour. Check your inbox or try again a little later." },
} as const;

export type LimitedAction = keyof typeof LIMITS;

export async function takeAction(userId: string, action: LimitedAction, db: any = adminDb()) {
  const { max, seconds, message } = LIMITS[action];
  const allowed = dbResult(await db.rpc("mehfil_take_action", { p_user_id: userId, p_action: action, p_max: max, p_window_seconds: seconds }));
  if (!allowed) throw new ApiFailure(message, 429);
}

/** Expand an IPv6 address into 8 lowercase 4-hex-digit groups (after validating with net.isIP). */
function expandIpv6(ip: string): string[] {
  const [head, tail] = ip.toLowerCase().split("::");
  const headParts = head ? head.split(":").filter(Boolean) : [];
  const tailParts = tail !== undefined ? tail.split(":").filter(Boolean) : [];
  const missing = 8 - headParts.length - tailParts.length;
  const full = tail !== undefined
    ? [...headParts, ...Array<string>(missing).fill("0"), ...tailParts]
    : headParts;
  return full.map((g) => g.padStart(4, "0"));
}

/** Validate and normalize an IP literal; maps IPv4-mapped IPv6 (dotted or hex) to IPv4 and IPv6 to /64. */
export function normalizeIp(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const candidate = raw.trim().toLowerCase();
  if (!candidate || candidate.length > 64) return null;
  const family = isIP(candidate);
  if (family === 4) return candidate;
  if (family === 6) {
    const dottedTail = /^([^.]*):(\d{1,3}(?:\.\d{1,3}){3})$/.exec(candidate);
    if (dottedTail && isIP(dottedTail[2]) === 4) {
      const prefix = expandIpv6(`${dottedTail[1]}:0:0`).slice(0, 6);
      if (prefix.slice(0, 5).every((g) => g === "0000") && prefix[5] === "ffff") return dottedTail[2];
      return candidate;
    }
    const groups = expandIpv6(candidate);
    if (groups.slice(0, 5).every((g) => g === "0000") && groups[5] === "ffff") {
      const hi = parseInt(groups[6], 16);
      const lo = parseInt(groups[7], 16);
      return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
    }
    return `${groups.slice(0, 4).join(":")}::/64`;
  }
  return null;
}

/**
 * Extract the client IP using deployment-appropriate proxy headers:
 * - On Vercel (process.env.VERCEL set): trust x-vercel-forwarded-for (first valid), then x-real-ip.
 * - Elsewhere: trust x-real-ip, then the rightmost valid entry of x-forwarded-for so attacker-prepended
 *   leftmost entries cannot rotate buckets. Ingress must strip/overwrite these headers (needs_validation).
 */
export function trustedClientIp(req: NextRequest): string | null {
  if (process.env.VERCEL) {
    const vercelHeader = req.headers.get("x-vercel-forwarded-for");
    if (vercelHeader) {
      const first = vercelHeader.split(",")[0];
      const normalized = normalizeIp(first);
      if (normalized) return normalized;
    }
    return normalizeIp(req.headers.get("x-real-ip"));
  }
  const realIp = normalizeIp(req.headers.get("x-real-ip"));
  if (realIp) return realIp;
  const forwarded = req.headers.get("x-forwarded-for");
  if (!forwarded) return null;
  const parts = forwarded.split(",").map((part) => part.trim()).filter(Boolean);
  for (let i = parts.length - 1; i >= 0; i--) {
    const normalized = normalizeIp(parts[i]);
    if (normalized) return normalized;
  }
  return null;
}

export function hashLimitKey(bucket: string, value: string): string {
  const secret = process.env.MEHFIL_EMAIL_SECRET?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || "";
  if (!secret) throw new ApiFailure("Production database is not configured", 503);
  return createHmac("sha256", secret).update(`${bucket}:${value}`).digest("hex");
}

export async function takeKeyedAction(
  bucket: string,
  value: string,
  max: number,
  seconds: number,
  message: string,
  db: any = adminDb(),
) {
  const keyHash = hashLimitKey(bucket, value);
  const allowed = dbResult(await db.rpc("mehfil_take_keyed_action", {
    p_bucket: bucket,
    p_key_hash: keyHash,
    p_max: max,
    p_window_seconds: seconds,
  }));
  if (!allowed) throw new ApiFailure(message, 429);
}

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { EmailCategory } from "@/lib/notification-copy";

/**
 * Email is sent through Resend (https://resend.com) with one HTTPS call, so there is no SDK.
 * It is switched on only when every setting below is present; otherwise notices still appear in
 * the app and emails are skipped.
 */
export function emailConfig() {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.MEHFIL_EMAIL_FROM?.trim();
  const secret = process.env.MEHFIL_EMAIL_SECRET?.trim();
  const site = process.env.MEHFIL_SITE_URL?.trim().replace(/\/$/, "");
  return apiKey && from && secret && secret.length >= 32 && site ? { apiKey, from, secret, site } : null;
}

export const emailEnabled = () => emailConfig() !== null;

type Outgoing = {
  to: string; subject: string; html: string; text: string;
  /** Sent as Resend's Idempotency-Key, so a retry after a timeout never sends twice. */
  idempotencyKey?: string;
  unsubscribeUrl?: string;
};

type SendResult = { ok: true } | { ok: false; retry: boolean; error: string };

export async function sendEmail(message: Outgoing): Promise<SendResult> {
  const config = emailConfig();
  if (!config) return { ok: false, retry: false, error: "Email is not configured" };
  const headers: Record<string, string> = {};
  if (message.unsubscribeUrl) {
    // One-click unsubscribe (RFC 8058), which Gmail and Yahoo expect from bulk senders.
    headers["List-Unsubscribe"] = `<${message.unsubscribeUrl}>`;
    headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
  }
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json",
        ...(message.idempotencyKey ? { "Idempotency-Key": message.idempotencyKey } : {}),
      },
      body: JSON.stringify({ from: config.from, to: [message.to], subject: message.subject, html: message.html, text: message.text, headers }),
      signal: AbortSignal.timeout(15_000),
    });
    if (response.ok) return { ok: true };
    const detail = (await response.text().catch(() => "")).slice(0, 300);
    // Rate limits and server errors are worth retrying; a rejected address or message is not.
    return { ok: false, retry: response.status === 429 || response.status >= 500, error: `Resend ${response.status}: ${detail}` };
  } catch (error) {
    return { ok: false, retry: true, error: `Resend unreachable: ${(error as Error).message}` };
  }
}

// ---------------------------------------------------------------------------
// Signed links. Tokens carry their own signature, so no table is needed.
// ---------------------------------------------------------------------------
const sign = (secret: string, payload: string) => createHmac("sha256", secret).update(payload).digest("base64url");

function sameSignature(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** A short fingerprint of an address, so a link stops working if the address on the account changes. */
const emailPrint = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex").slice(0, 16);

const VERIFY_DAYS = 3;

export function emailVerificationToken(userId: string, email: string, now = Date.now()) {
  const config = emailConfig();
  if (!config) throw new Error("Email is not configured");
  const expires = Math.floor(now / 1000) + VERIFY_DAYS * 86400;
  const payload = `${userId}.${emailPrint(email)}.${expires}`;
  return `${payload}.${sign(config.secret, `verify|${payload}`)}`;
}

/** The user id and address fingerprint of a valid, unexpired confirmation link, or null. */
export function readVerificationToken(token: string, now = Date.now()) {
  const config = emailConfig();
  const parts = token.split(".");
  if (!config || parts.length !== 4) return null;
  const [userId, print, expires, signature] = parts;
  if (!sameSignature(signature, sign(config.secret, `verify|${userId}.${print}.${expires}`))) return null;
  if (Number(expires) * 1000 < now) return null;
  return { userId, matches: (email: string) => emailPrint(email) === print };
}

const CATEGORIES: EmailCategory[] = ["updates", "reminders", "hostAlerts"];

/** Unsubscribe links never expire: an old email must still let someone stop the emails. */
export function unsubscribeToken(userId: string, category: EmailCategory) {
  const config = emailConfig();
  if (!config) throw new Error("Email is not configured");
  return `${userId}.${category}.${sign(config.secret, `unsubscribe|${userId}|${category}`)}`;
}

export function readUnsubscribeToken(token: string) {
  const config = emailConfig();
  const parts = token.split(".");
  if (!config || parts.length !== 3) return null;
  const [userId, category, signature] = parts;
  if (!CATEGORIES.includes(category as EmailCategory)) return null;
  if (!sameSignature(signature, sign(config.secret, `unsubscribe|${userId}|${category}`))) return null;
  return { userId, category: category as EmailCategory };
}

// ---------------------------------------------------------------------------
// Resend webhooks are signed with Svix: base64(HMAC-SHA256(key, "id.timestamp.body")).
// ---------------------------------------------------------------------------
export function verifyWebhook(body: string, headers: { id: string | null; timestamp: string | null; signature: string | null }, now = Date.now()) {
  const secret = process.env.RESEND_WEBHOOK_SECRET?.trim();
  if (!secret || !headers.id || !headers.timestamp || !headers.signature) return false;
  // Refuse replays of old deliveries.
  if (Math.abs(now / 1000 - Number(headers.timestamp)) > 300) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = createHmac("sha256", key).update(`${headers.id}.${headers.timestamp}.${body}`).digest("base64");
  return headers.signature.split(" ").some((entry) => {
    const [version, value] = entry.split(",");
    return version === "v1" && Boolean(value) && sameSignature(value, expected);
  });
}

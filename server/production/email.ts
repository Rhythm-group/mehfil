import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { CATEGORY_LABELS, type EmailCategory } from "@/lib/notification-copy";

/**
 * Email goes out one of two ways, whichever is configured (Resend wins if both are):
 *  - Resend (https://resend.com): RESEND_API_KEY and MEHFIL_EMAIL_FROM, one HTTPS call, no SDK.
 *  - SMTP, e.g. a Gmail account: SMTP_USER and SMTP_PASSWORD (for Gmail, an app password),
 *    with SMTP_HOST and SMTP_PORT defaulting to Gmail (smtp.gmail.com, 465).
 * Either way MEHFIL_EMAIL_SECRET and MEHFIL_SITE_URL are needed too. Without a complete setup,
 * notices still appear in the app and emails are skipped.
 */
export function emailConfig() {
  const secret = process.env.MEHFIL_EMAIL_SECRET?.trim();
  const site = process.env.MEHFIL_SITE_URL?.trim().replace(/\/$/, "");
  if (!secret || secret.length < 32 || !site) return null;
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.MEHFIL_EMAIL_FROM?.trim();
  if (apiKey && from) return { transport: "resend" as const, apiKey, from, secret, site };
  const user = process.env.SMTP_USER?.trim();
  // App passwords are shown in groups of four; spaces are not part of them.
  const password = process.env.SMTP_PASSWORD?.replace(/\s+/g, "");
  if (user && password) {
    const port = Number(process.env.SMTP_PORT) || 465;
    const smtp = { host: process.env.SMTP_HOST?.trim() || "smtp.gmail.com", port, secure: port === 465, user, password };
    // Gmail sends from the signed-in account whatever the From says, so default to it.
    return { transport: "smtp" as const, smtp, from: from || `Mehfil <${user}>`, secret, site };
  }
  return null;
}

export const emailEnabled = () => emailConfig() !== null;

type Outgoing = {
  to: string; subject: string; html: string; text: string;
  /** Resend's Idempotency-Key, and over SMTP a fixed Message-ID, so a retry after a timeout
   *  doesn't send twice (Resend refuses it; Gmail shows one copy). */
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
  if (config.transport === "smtp") return sendSmtp(config.smtp, config.from, message, headers);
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

type SmtpSettings = { host: string; port: number; secure: boolean; user: string; password: string };

// One pooled connection per server instance, reused while it stays warm.
let transport: { key: string; send: (mail: Record<string, unknown>) => Promise<unknown> } | null = null;

async function smtpTransport(smtp: SmtpSettings) {
  // A changed password (or server) gets a fresh connection rather than the old signed-in one.
  const key = createHash("sha256").update(`${smtp.host}:${smtp.port}:${smtp.user}:${smtp.password}`).digest("hex");
  if (transport?.key !== key) {
    const { createTransport } = await import("nodemailer");
    const sender = createTransport({
      host: smtp.host, port: smtp.port, secure: smtp.secure, auth: { user: smtp.user, pass: smtp.password },
      pool: true, maxConnections: 1, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000,
    });
    transport = { key, send: (mail) => sender.sendMail(mail) };
  }
  return transport;
}

async function sendSmtp(smtp: SmtpSettings, from: string, message: Outgoing, headers: Record<string, string>): Promise<SendResult> {
  try {
    const { send } = await smtpTransport(smtp);
    await send({
      from, to: message.to, subject: message.subject, html: message.html, text: message.text, headers,
      ...(message.idempotencyKey ? { messageId: `<${message.idempotencyKey}@mehfil>` } : {}),
    });
    return { ok: true };
  } catch (error) {
    const e = error as { responseCode?: number; response?: string; code?: string; message: string };
    const detail = (e.response || e.message || "").slice(0, 300);
    // A wrong password or a refused address won't fix itself. Temporary (4xx) replies, a full
    // daily quota (Gmail's 550 5.4.5) and dropped connections are retried later.
    const permanent = e.code === "EAUTH" || (e.responseCode !== undefined && e.responseCode >= 500 && !/5\.4\.5/.test(detail));
    if (e.code === "EAUTH") transport = null;
    return { ok: false, retry: !permanent, error: `SMTP ${e.responseCode ?? e.code ?? "error"}: ${detail}` };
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

const CATEGORIES = Object.keys(CATEGORY_LABELS) as EmailCategory[];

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

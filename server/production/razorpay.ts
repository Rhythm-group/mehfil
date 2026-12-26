import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Razorpay, reached over HTTPS with no SDK. Mehfil is a Razorpay technology partner: each host
 * connects their own Razorpay account through OAuth, and Mehfil creates payment links and refunds on
 * that account with the host's token. Guest money settles to the host; Mehfil never holds it.
 *
 * Settings (all server-side):
 *   RAZORPAY_CLIENT_ID, RAZORPAY_CLIENT_SECRET — the Mehfil app in Razorpay's partner dashboard
 *   RAZORPAY_WEBHOOK_SECRET — the app's webhook secret
 *   RAZORPAY_MODE — "test" (default) or "live"
 *   MEHFIL_GATEWAY_SECRET — 32+ random characters: encrypts hosts' tokens and signs pay links.
 *     Keep it stable: changing it disconnects every host and breaks pay links already emailed.
 *   MEHFIL_PAYMENT_FEE_PERCENT — the payment fee the guest pays on top (default 2.36: Razorpay's 2%
 *     plus 18% GST on it)
 */
const AUTH = "https://auth.razorpay.com";
const API = "https://api.razorpay.com/v1";

export type GatewayConfig = {
  clientId: string; clientSecret: string; webhookSecret: string; mode: "test" | "live"; secret: string; feePercent: number;
};

export function gatewayConfig(): GatewayConfig | null {
  const clientId = process.env.RAZORPAY_CLIENT_ID?.trim();
  const clientSecret = process.env.RAZORPAY_CLIENT_SECRET?.trim();
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  const secret = process.env.MEHFIL_GATEWAY_SECRET?.trim();
  if (!clientId || !clientSecret || !webhookSecret || !secret || secret.length < 32) return null;
  const fee = Number(process.env.MEHFIL_PAYMENT_FEE_PERCENT ?? 2.36);
  return {
    clientId, clientSecret, webhookSecret, secret,
    mode: process.env.RAZORPAY_MODE?.trim() === "live" ? "live" : "test",
    feePercent: Number.isFinite(fee) && fee >= 0 && fee <= 10 ? fee : 2.36,
  };
}

export class GatewayError extends Error {
  constructor(message: string, readonly status = 0, readonly code = "") { super(message); }
}

// ---------------------------------------------------------------------------
// Money: what the guest is charged for the online part of a place.
// ---------------------------------------------------------------------------
export function chargeFor(onlineRupees: number, feePercent: number) {
  const base = Math.round(onlineRupees * 100);
  const fee = Math.ceil((base * feePercent) / 100);
  return { basePaise: base, feePaise: fee, chargePaise: base + fee };
}

// ---------------------------------------------------------------------------
// Secrets at rest: hosts' tokens are encrypted (AES-256-GCM) before they reach the database.
// ---------------------------------------------------------------------------
const key = (secret: string, purpose: string) => createHash("sha256").update(`${purpose}|${secret}`).digest();

export function encryptToken(plain: string, secret: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(secret, "tokens"), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}

export function decryptToken(sealed: string, secret: string) {
  const [version, iv, tag, body] = sealed.split(".");
  if (version !== "v1" || !iv || !tag || !body) throw new GatewayError("Unreadable token");
  const decipher = createDecipheriv("aes-256-gcm", key(secret, "tokens"), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
}

const same = (a: string, b: string) => {
  const x = Buffer.from(a); const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

// ---------------------------------------------------------------------------
// Pay links in emails: /api/v1/pay/<token>/ opens the guest's Razorpay payment page without signing
// in. The token names the place and is signed, so nobody can guess another guest's link.
// ---------------------------------------------------------------------------
export function payToken(requestId: string, secret: string) {
  const sig = createHmac("sha256", key(secret, "pay")).update(requestId).digest("base64url").slice(0, 32);
  return `${Buffer.from(requestId).toString("base64url")}.${sig}`;
}

export function readPayToken(token: string, secret: string): string | null {
  const [id64, sig] = token.split(".");
  if (!id64 || !sig) return null;
  let requestId: string;
  try { requestId = Buffer.from(id64, "base64url").toString("utf8"); } catch { return null; }
  if (!/^[\w-]{1,64}$/.test(requestId)) return null;
  return same(payToken(requestId, secret).split(".")[1], sig) ? requestId : null;
}

// ---------------------------------------------------------------------------
// Webhooks: X-Razorpay-Signature is the hex HMAC-SHA256 of the raw body with the webhook secret.
// ---------------------------------------------------------------------------
export function verifyWebhookSignature(rawBody: string, signature: string | null, webhookSecret: string) {
  if (!signature) return false;
  const expected = createHmac("sha256", webhookSecret).update(rawBody).digest("hex");
  return same(expected, signature.trim());
}

// ---------------------------------------------------------------------------
// OAuth: connecting a host's Razorpay account.
// ---------------------------------------------------------------------------
export function authorizeUrl(config: GatewayConfig, p: { state: string; redirectUri: string }) {
  const q = new URLSearchParams({ client_id: config.clientId, response_type: "code", redirect_uri: p.redirectUri, scope: "read_write", state: p.state });
  return `${AUTH}/authorize?${q}`;
}

export type Tokens = { accessToken: string; refreshToken: string; publicToken?: string; accountId: string; expiresAt: Date; refreshExpiresAt: Date };

async function post(url: string, body: Record<string, unknown>, headers: Record<string, string> = {}) {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    throw new GatewayError(`Razorpay unreachable: ${(error as Error).message}`);
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const e = (data as { error?: { description?: string; code?: string } }).error;
    throw new GatewayError(e?.description || `Razorpay ${response.status}`, response.status, e?.code || "");
  }
  return data as Record<string, any>;
}

function tokensFrom(data: Record<string, any>, previousAccount?: string): Tokens {
  if (!data.access_token || !data.refresh_token) throw new GatewayError("Razorpay returned no tokens");
  const accountId = data.razorpay_account_id || previousAccount;
  if (!accountId) throw new GatewayError("Razorpay returned no account");
  return {
    accessToken: data.access_token, refreshToken: data.refresh_token, publicToken: data.public_token, accountId,
    expiresAt: new Date(Date.now() + (Number(data.expires_in) || 7_776_000) * 1000),
    // Refresh tokens last 180 days from when they were issued.
    refreshExpiresAt: new Date(Date.now() + 180 * 86400_000),
  };
}

export async function exchangeCode(config: GatewayConfig, p: { code: string; redirectUri: string }) {
  return tokensFrom(await post(`${AUTH}/token`, {
    client_id: config.clientId, client_secret: config.clientSecret, grant_type: "authorization_code",
    redirect_uri: p.redirectUri, code: p.code, mode: config.mode,
  }));
}

export async function refreshTokens(config: GatewayConfig, refreshToken: string, accountId: string) {
  return tokensFrom(await post(`${AUTH}/token`, {
    client_id: config.clientId, client_secret: config.clientSecret, grant_type: "refresh_token", refresh_token: refreshToken,
  }), accountId);
}

export async function revokeToken(config: GatewayConfig, token: string) {
  await post(`${AUTH}/revoke`, { client_id: config.clientId, client_secret: config.clientSecret, token_type_hint: "access_token", token });
}

// ---------------------------------------------------------------------------
// Payment links and refunds, on the host's account.
// ---------------------------------------------------------------------------
async function api(token: string, method: "GET" | "POST", path: string, body?: Record<string, unknown>) {
  if (method === "POST") return post(`${API}${path}`, body || {}, { Authorization: `Bearer ${token}` });
  let response: Response;
  try {
    response = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) });
  } catch (error) { throw new GatewayError(`Razorpay unreachable: ${(error as Error).message}`); }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new GatewayError((data as any)?.error?.description || `Razorpay ${response.status}`, response.status, (data as any)?.error?.code || "");
  return data as Record<string, any>;
}

type NewLink = {
  amountPaise: number; description: string; referenceId: string; expireBy: number; callbackUrl: string;
  customer: { name: string; email?: string; contact?: string }; notes: Record<string, string>;
};

export async function createPaymentLink(token: string, link: NewLink) {
  const data = await api(token, "POST", "/payment_links", {
    amount: link.amountPaise, currency: "INR", accept_partial: false,
    description: link.description.slice(0, 2048), reference_id: link.referenceId.slice(0, 40),
    expire_by: link.expireBy, customer: link.customer,
    // Mehfil sends its own emails and reminders with the link.
    notify: { sms: false, email: false }, reminder_enable: false,
    callback_url: link.callbackUrl, callback_method: "get", notes: link.notes,
  });
  if (!data.id || !data.short_url) throw new GatewayError("Razorpay returned no link");
  return { id: String(data.id), url: String(data.short_url) };
}

export async function cancelPaymentLink(token: string, linkId: string) {
  await api(token, "POST", `/payment_links/${encodeURIComponent(linkId)}/cancel`);
}

/** Refunds already made on a payment (to avoid ever refunding the same place twice). */
export async function listRefunds(token: string, paymentId: string): Promise<Array<{ id: string; status?: string; notes?: Record<string, string> }>> {
  const data = await api(token, "GET", `/payments/${encodeURIComponent(paymentId)}/refunds?count=100`);
  return Array.isArray(data.items) ? data.items.map((r: any) => ({ id: String(r.id), status: r.status, notes: r.notes && typeof r.notes === "object" ? r.notes : undefined })) : [];
}

export async function refundPayment(token: string, paymentId: string, amountPaise: number, notes: Record<string, string>) {
  const data = await api(token, "POST", `/payments/${encodeURIComponent(paymentId)}/refund`, { amount: amountPaise, speed: "normal", notes });
  if (!data.id) throw new GatewayError("Razorpay returned no refund");
  return String(data.id);
}

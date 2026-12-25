import { createCipheriv, createECDH, createHmac, createPrivateKey, randomBytes, sign, type ECDH } from "node:crypto";

/**
 * Web Push with Node's own crypto: messages are encrypted for the phone (RFC 8291, aes128gcm)
 * and signed as coming from Mehfil (VAPID, RFC 8292). Switched on by three settings.
 *
 * Make the keys with:
 *   node -e 'const c=require("crypto").createECDH("prime256v1");c.generateKeys();console.log(c.getPublicKey("base64url"));console.log(c.getPrivateKey("base64url"))'
 */
export function pushConfig() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim();
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null;
}

export type PushSubscriptionKeys = { endpoint: string; p256dh: string; auth: string };

/** Only the browsers' real push services, so the server never sends requests to arbitrary addresses. */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /^web\.push\.apple\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];

export function validPushEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== "string" || endpoint.length > 1000) return false;
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:" && !url.port && PUSH_HOSTS.some((host) => host.test(url.hostname));
  } catch { return false; }
}

const hmac = (key: Buffer, data: Buffer) => createHmac("sha256", key).update(data).digest();

/** Encrypts a payload for one subscription (RFC 8291 §3.4, RFC 8188 single record). */
export function encryptPayload(payload: string, keys: { p256dh: string; auth: string }, salt = randomBytes(16), server?: ECDH) {
  const clientPublic = Buffer.from(keys.p256dh, "base64url");
  const authSecret = Buffer.from(keys.auth, "base64url");
  if (clientPublic.length !== 65 || authSecret.length !== 16) throw new Error("Invalid subscription keys");
  // A fresh key pair for every message, unless a test supplies one.
  if (!server) { server = createECDH("prime256v1"); server.generateKeys(); }
  const serverPublic = server.getPublicKey();
  const shared = server.computeSecret(clientPublic);

  const ikm = hmac(hmac(authSecret, shared), Buffer.concat([Buffer.from("WebPush: info\0"), clientPublic, serverPublic, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from("Content-Encoding: aes128gcm\0\x01")).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from("Content-Encoding: nonce\0\x01")).subarray(0, 12);

  const cipher = createCipheriv("aes-128-gcm", cek, nonce);
  // The 0x02 delimiter marks the last (and only) record.
  const body = Buffer.concat([cipher.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const header = Buffer.alloc(21);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header.writeUInt8(serverPublic.length, 20);
  return Buffer.concat([header, serverPublic, body]);
}

/** The VAPID JWT for a push service origin, signed with ES256. */
export function vapidToken(audience: string, config: { publicKey: string; privateKey: string; subject: string }, now = Date.now()) {
  const pub = Buffer.from(config.publicKey, "base64url");
  const key = createPrivateKey({
    format: "jwk",
    key: { kty: "EC", crv: "P-256", d: config.privateKey, x: pub.subarray(1, 33).toString("base64url"), y: pub.subarray(33, 65).toString("base64url") },
  });
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const unsigned = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: audience, exp: Math.floor(now / 1000) + 12 * 3600, sub: config.subject })}`;
  return `${unsigned}.${sign("sha256", Buffer.from(unsigned), { key, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
}

export type PushMessage = { title: string; body: string; url: string; tag?: string };
export type PushResult = "sent" | "gone" | "failed";

/** Sends one notification. "gone" means the phone unsubscribed: forget the subscription. */
export async function sendPush(subscription: PushSubscriptionKeys, message: PushMessage): Promise<PushResult> {
  const config = pushConfig();
  if (!config || !validPushEndpoint(subscription.endpoint)) return "failed";
  try {
    const response = await fetch(subscription.endpoint, {
      method: "POST",
      headers: {
        Authorization: `vapid t=${vapidToken(new URL(subscription.endpoint).origin, config)}, k=${config.publicKey}`,
        "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream",
        TTL: "86400", Urgency: "normal",
      },
      body: encryptPayload(JSON.stringify(message), subscription),
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 404 || response.status === 410) return "gone";
    return response.ok ? "sent" : "failed";
  } catch { return "failed"; }
}

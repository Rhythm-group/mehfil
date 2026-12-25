import crypto from "node:crypto";

/**
 * Identity verification connector.
 *
 * Mehfil verifies hosts with Aadhaar through DigiLocker using the OAuth 2.0
 * authorization-code flow with PKCE. The provider is chosen by
 * MEHFIL_IDENTITY_PROVIDER ("digilocker" by default). Until its credentials are
 * set, verification reports itself as unavailable and nobody can become a host.
 *
 * Only the verified name, a masked Aadhaar number and a keyed hash of the
 * provider's stable account id are stored — never the Aadhaar number, the
 * e-Aadhaar document or any access token.
 */

export type VerifiedIdentity = {
  /** Stable id for this person at the provider (e.g. the DigiLocker account id). Hashed before storage. */
  subject: string;
  fullName: string;
  /** Display-safe identifier such as "XXXX XXXX 1234". */
  maskedId: string;
};

export type IdentityProvider = {
  id: "digilocker" | "mock";
  authorizeUrl(params: { state: string; codeChallenge: string; redirectUri: string }): string;
  complete(params: { code: string; codeVerifier: string; redirectUri: string; userId: string; profileName: string }): Promise<VerifiedIdentity>;
};

export class IdentityError extends Error {
  constructor(message: string, readonly reason: "not_linked" | "failed" = "failed") { super(message); }
}

const env = (name: string) => process.env[name]?.trim() || undefined;

// ---------------------------------------------------------------------------
// DigiLocker (direct partner or a KYC provider exposing the same OAuth flow)
// ---------------------------------------------------------------------------
// Required: DIGILOCKER_CLIENT_ID, DIGILOCKER_CLIENT_SECRET, DIGILOCKER_AUTHORIZE_URL, DIGILOCKER_TOKEN_URL.
// Optional: DIGILOCKER_AADHAAR_URL — endpoint returning the e-Aadhaar XML, used only to read the masked number.
// Verify the token response fields against your provider's sandbox before launch; this connector reads
// `digilockerid` (or `sub`), `name` and `eaadhaar`, which is what DigiLocker documents for its token response.
function digilockerConfigured() {
  return ["DIGILOCKER_CLIENT_ID", "DIGILOCKER_CLIENT_SECRET", "DIGILOCKER_AUTHORIZE_URL", "DIGILOCKER_TOKEN_URL"].every((n) => env(n));
}

const digilocker: IdentityProvider = {
  id: "digilocker",
  authorizeUrl({ state, codeChallenge, redirectUri }) {
    const url = new URL(env("DIGILOCKER_AUTHORIZE_URL")!);
    url.search = new URLSearchParams({
      response_type: "code",
      client_id: env("DIGILOCKER_CLIENT_ID")!,
      redirect_uri: redirectUri,
      state,
      code_challenge: codeChallenge,
      code_challenge_method: "S256",
    }).toString();
    return url.toString();
  },
  async complete({ code, codeVerifier, redirectUri }) {
    const tokenResponse = await fetch(env("DIGILOCKER_TOKEN_URL")!, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        client_id: env("DIGILOCKER_CLIENT_ID")!,
        client_secret: env("DIGILOCKER_CLIENT_SECRET")!,
        redirect_uri: redirectUri,
        code_verifier: codeVerifier,
      }),
      cache: "no-store",
    });
    if (!tokenResponse.ok) throw new IdentityError(`DigiLocker token exchange failed (${tokenResponse.status})`);
    const token = await tokenResponse.json() as Record<string, unknown>;
    const subject = String(token.digilockerid || token.sub || "");
    let fullName = typeof token.name === "string" ? token.name.trim() : "";
    if (token.eaadhaar !== undefined && String(token.eaadhaar).toUpperCase() !== "Y") {
      throw new IdentityError("This DigiLocker account is not linked to an Aadhaar number.", "not_linked");
    }

    let maskedId = "Aadhaar via DigiLocker";
    const aadhaarUrl = env("DIGILOCKER_AADHAAR_URL");
    if (aadhaarUrl && typeof token.access_token === "string") {
      const xml = await fetch(aadhaarUrl, { headers: { Authorization: `Bearer ${token.access_token}` }, cache: "no-store" })
        .then((r) => (r.ok ? r.text() : ""))
        .catch(() => "");
      // Read only the masked number and name attributes; the document itself is discarded.
      const last4 = /\buid="[^"]*?(\d{4})"/.exec(xml)?.[1];
      if (last4) maskedId = `XXXX XXXX ${last4}`;
      if (!fullName) fullName = /<Poi[^>]*\bname="([^"]+)"/.exec(xml)?.[1]?.trim() || "";
    }
    if (!subject || !fullName) throw new IdentityError("DigiLocker did not return the expected identity details.");
    return { subject, fullName, maskedId };
  },
};

// ---------------------------------------------------------------------------
// Mock provider — development only. Never available when NODE_ENV=production.
// Set MEHFIL_IDENTITY_PROVIDER=mock to try the host flow locally.
// ---------------------------------------------------------------------------
const mock: IdentityProvider = {
  id: "mock",
  authorizeUrl({ state, redirectUri }) {
    return `${redirectUri}?${new URLSearchParams({ state, code: "mock-approved" })}`;
  },
  async complete({ code, userId, profileName }) {
    if (code !== "mock-approved") throw new IdentityError("Mock verification was declined.");
    const last4 = String(parseInt(crypto.createHash("sha256").update(userId).digest("hex").slice(0, 8), 16) % 10000).padStart(4, "0");
    return { subject: `mock-${userId}`, fullName: profileName, maskedId: `XXXX XXXX ${last4}` };
  },
};

export function identityProvider(): IdentityProvider | null {
  const choice = env("MEHFIL_IDENTITY_PROVIDER") || "digilocker";
  if (choice === "mock") return process.env.NODE_ENV === "production" ? null : mock;
  if (choice === "digilocker" && digilockerConfigured() && identityHashSecret()) return digilocker;
  return null;
}

function identityHashSecret() {
  const secret = env("MEHFIL_IDENTITY_HASH_SECRET");
  if (secret) return secret;
  return process.env.NODE_ENV === "production" ? undefined : "development-only-identity-secret";
}

/** Keyed hash so the stored value cannot be reversed or matched without the server secret. */
export function identityHash(providerId: string, subject: string) {
  return crypto.createHmac("sha256", identityHashSecret()!).update(`${providerId}:${subject}`).digest("hex");
}

export function newPkcePair() {
  const verifier = crypto.randomBytes(32).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

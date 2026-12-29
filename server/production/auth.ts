import { prefsOf } from "@/lib/notification-copy";
import { emailEnabled } from "./email";
import { socialsOf } from "@/lib/socials";
import type { NextRequest } from "next/server";
import { adminDb, ApiFailure, dbResult } from "./config";

/** The signed-in person, as proven by their access token. */
export type AuthUser = { id: string; phone: string };

/**
 * Verifies the bearer token. With Supabase's asymmetric signing keys the signature is checked locally
 * against the cached public keys (no network call per request); projects still on the legacy shared
 * secret fall back to asking Supabase Auth. Trade-off: a signed-out session stays valid until its
 * access token expires (one hour by default).
 */
export async function currentUser(req: NextRequest): Promise<AuthUser> {
  const authorization = req.headers.get("authorization") || "";
  const match = /^Bearer ([A-Za-z0-9._-]+)$/.exec(authorization);
  if (!match) throw new ApiFailure("Sign in required", 401);
  const { data, error } = await adminDb().auth.getClaims(match[1]);
  const claims = data?.claims as { sub?: string; phone?: string; role?: string } | undefined;
  if (error || !claims?.sub || claims.role !== "authenticated" || !claims.phone) throw new ApiFailure("Invalid session", 401);
  return { id: claims.sub, phone: claims.phone.startsWith("+") ? claims.phone : `+${claims.phone}` };
}

export async function optionalUser(req: NextRequest): Promise<AuthUser | null> {
  if (!req.headers.has("authorization")) return null;
  return currentUser(req);
}

export async function ensureProfile(user: AuthUser) {
  const db = adminDb();
  const { data: existing, error: lookupError } = await db
    .from("users")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();
  if (lookupError) dbResult({ data: null, error: lookupError });
  if (existing) return existing;
  const phone = user.phone;
  if (!phone) throw new ApiFailure("A phone account is required", 403);
  const { data, error } = await db
    .from("users")
    .insert({
      id: user.id,
      phone,
      name: "New member",
      email: `${user.id}@placeholder.invalid`,
      verified: true,
      host_verified: false,
    })
    .select("*")
    .single();
  if (error?.code === "23505") {
    // Two requests can create the same first-login profile concurrently.
    const retry = await db.from("users").select("*").eq("id", user.id).maybeSingle();
    if (retry.error) dbResult({ data: null, error: retry.error });
    if (retry.data) return retry.data;
  }
  if (!data && !error) throw new ApiFailure("Profile could not be created", 503);
  return dbResult({ data: data!, error });
}

/** What hosting needs: a real name, an email and a date of birth. There is no identity check. */
export function requireHostProfile(profile: Awaited<ReturnType<typeof ensureProfile>>) {
  if (!profile.name.trim() || profile.name === "New member" || profile.email.endsWith("@placeholder.invalid") || !profile.dob) {
    throw new ApiFailure("Add your name, email and date of birth before hosting", 403);
  }
}

export function publicProfile(row: Awaited<ReturnType<typeof ensureProfile>>) {
  return {
    id: row.id,
    phone: row.phone,
    name: row.name,
    email: row.email.endsWith("@placeholder.invalid") ? "" : row.email,
    dob: row.dob || undefined,
    verified: row.verified,
    isHost: row.host_verified,
    avatar: row.avatar_url || undefined,
    bio: row.bio || undefined,
    interests: row.interests || [],
    socials: socialsOf(row),
    emailVerified: Boolean(row.email_verified_at),
    /** A confirmation link has gone out for this address (none if it was saved before email was on). */
    emailLinkSent: Boolean(row.email_verification_sent_at),
    emailPrefs: prefsOf(row),
    emailDelivery: emailEnabled(),
  };
}

import type { NextRequest } from "next/server";
import type { User } from "@supabase/supabase-js";
import { adminDb, ApiFailure, dbResult } from "./config";

export async function currentUser(req: NextRequest): Promise<User> {
  const authorization = req.headers.get("authorization") || "";
  const match = /^Bearer ([A-Za-z0-9._-]+)$/.exec(authorization);
  if (!match) throw new ApiFailure("Sign in required", 401);
  const { data, error } = await adminDb().auth.getUser(match[1]);
  if (error || !data.user || !data.user.phone) throw new ApiFailure("Invalid session", 401);
  return data.user;
}

export async function optionalUser(req: NextRequest): Promise<User | null> {
  if (!req.headers.has("authorization")) return null;
  return currentUser(req);
}

export async function ensureProfile(user: User) {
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

export function publicProfile(row: Awaited<ReturnType<typeof ensureProfile>>) {
  return {
    id: row.id,
    phone: row.phone,
    name: row.name,
    email: row.email.endsWith("@placeholder.invalid") ? "" : row.email,
    dob: row.dob || undefined,
    verified: row.verified,
    hostVerified: row.host_verified,
    role: row.host_verified ? "host" : "guest",
    kycStatus: row.host_verified ? "verified" : "unverified",
    avatar: row.avatar_url || undefined,
  };
}

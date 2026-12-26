import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { adminDb, ApiFailure, dbResult } from "./config";
import { currentUser, ensureProfile } from "./auth";
import { fail, ok } from "./http";
import { IdentityError, identityHash, identityProvider, newPkcePair } from "./identity";
import { takeAction } from "./limits";
import { reportError } from "./report-error";

const SESSION_MINUTES = 10;
const STATE_COOKIE = "mehfil_verify";
const MAX_SESSIONS_PER_HOUR = 5;

type ProfileRow = Awaited<ReturnType<typeof ensureProfile>>;

function profileComplete(profile: ProfileRow) {
  return profile.name !== "New member" && !profile.email.endsWith("@placeholder.invalid") && Boolean(profile.dob);
}

function siteOrigin(req: NextRequest) {
  return (process.env.MEHFIL_SITE_URL?.trim() || req.nextUrl.origin).replace(/\/$/, "");
}

const sha256 = (value: string) => crypto.createHash("sha256").update(value).digest("hex");

async function verifiedHost(req: NextRequest) {
  const user = await currentUser(req);
  const profile = await ensureProfile(user);
  if (!profile.host_verified) throw new ApiFailure("Verify your identity before hosting", 403);
  return { user, profile };
}

// ---------------------------------------------------------------------------
// Identity verification
// ---------------------------------------------------------------------------

export async function verificationStatus(req: NextRequest) {
  try {
    const user = await currentUser(req);
    const profile = await ensureProfile(user);
    const result = await adminDb().from("host_verifications").select("id_masked,full_name,verified_at,provider")
      .eq("user_id", user.id).maybeSingle();
    const row = dbResult(result);
    return ok({
      verified: Boolean(profile.host_verified),
      maskedId: row?.id_masked || null,
      verifiedName: row?.full_name || null,
      verifiedAt: row?.verified_at || null,
      available: Boolean(identityProvider()),
    });
  } catch (error) { return fail(error); }
}

export async function startVerification(req: NextRequest) {
  try {
    const user = await currentUser(req);
    const profile = await ensureProfile(user);
    if (!profileComplete(profile)) throw new ApiFailure("Add your name, email and date of birth first", 403);
    if (profile.host_verified) throw new ApiFailure("Your identity is already verified", 409);
    const provider = identityProvider();
    if (!provider) throw new ApiFailure("Identity verification isn't set up yet. Please check back soon.", 503);

    const db = adminDb();
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const recent = await db.from("verification_sessions").select("state").eq("user_id", user.id).gte("created_at", since).limit(MAX_SESSIONS_PER_HOUR);
    if (dbResult({ data: recent.data || [], error: recent.error }).length >= MAX_SESSIONS_PER_HOUR) {
      throw new ApiFailure("Too many verification attempts. Try again in an hour.", 429);
    }

    const state = crypto.randomBytes(32).toString("base64url");
    const { verifier, challenge } = newPkcePair();
    dbResult(await db.from("verification_sessions").insert({
      state, user_id: user.id, provider: provider.id, code_verifier: verifier,
      expires_at: new Date(Date.now() + SESSION_MINUTES * 60 * 1000).toISOString(),
    }));

    const redirectUri = `${siteOrigin(req)}/api/v1/host/verification/callback/`;
    const response = ok({ url: provider.authorizeUrl({ state, codeChallenge: challenge, redirectUri }) });
    // Bind the session to this browser so a link started by someone else cannot verify their account with your identity.
    response.cookies.set(STATE_COOKIE, sha256(state), {
      httpOnly: true, sameSite: "lax", secure: redirectUri.startsWith("https://"),
      path: "/api/v1/host/verification", maxAge: SESSION_MINUTES * 60,
    });
    return response;
  } catch (error) { return fail(error); }
}

/** DigiLocker redirects the browser here. Always answers with a redirect back to the Host page. */
export async function completeVerification(req: NextRequest) {
  const origin = siteOrigin(req);
  const back = (result: "verified" | "cancelled" | "expired" | "mismatch" | "duplicate" | "retired" | "not_linked" | "failed") => {
    const response = NextResponse.redirect(`${origin}/host/?verification=${result}`, 303);
    response.cookies.set(STATE_COOKIE, "", { path: "/api/v1/host/verification", maxAge: 0 });
    return response;
  };
  try {
    const state = req.nextUrl.searchParams.get("state") || "";
    const code = req.nextUrl.searchParams.get("code") || "";
    if (req.nextUrl.searchParams.get("error") || !code) return back("cancelled");
    if (!state || req.cookies.get(STATE_COOKIE)?.value !== sha256(state)) return back("mismatch");

    const db = adminDb();
    // Claim the session atomically so the same redirect cannot be replayed.
    const claimed = dbResult(await db.from("verification_sessions").update({ used_at: new Date().toISOString() })
      .eq("state", state).is("used_at", null).gt("expires_at", new Date().toISOString()).select("*").maybeSingle());
    if (!claimed) return back("expired");

    const provider = identityProvider();
    if (!provider || provider.id !== claimed.provider) return back("failed");
    const profile = dbResult(await db.from("users").select("*").eq("id", claimed.user_id).maybeSingle());
    if (!profile) return back("failed");

    const identity = await provider.complete({
      code, codeVerifier: claimed.code_verifier, redirectUri: `${origin}/api/v1/host/verification/callback/`,
      userId: claimed.user_id, profileName: profile.name,
    });
    const idHash = identityHash(provider.id, identity.subject);
    const owner = dbResult(await db.from("host_verifications").select("user_id").eq("id_hash", idHash).maybeSingle());
    if (owner && owner.user_id !== claimed.user_id) return back("duplicate");
    // An identity behind an account deleted in the last 180 days can't verify a new host account yet.
    const retired = dbResult(await db.from("retired_identities").select("id_hash").eq("id_hash", idHash).maybeSingle());
    if (retired) return back("retired");

    dbResult(await db.from("host_verifications").upsert({
      user_id: claimed.user_id, document_type: "aadhaar", provider: provider.id,
      id_masked: identity.maskedId, id_hash: idHash, full_name: identity.fullName,
      verified_at: new Date().toISOString(),
    }, { onConflict: "user_id" }));
    // Aadhaar verification alone makes the person a host.
    dbResult(await db.from("users").update({ host_verified: true, updated_at: new Date().toISOString() }).eq("id", claimed.user_id));
    return back("verified");
  } catch (error) {
    if (error instanceof IdentityError && error.reason === "not_linked") return back("not_linked");
    console.error("[identity] verification failed:", error instanceof Error ? error.message : "unknown error");
    reportError(error, "identity");
    return back("failed");
  }
}

// ---------------------------------------------------------------------------
// Drafts
// ---------------------------------------------------------------------------
const MAX_DRAFTS = 20;
const MAX_DRAFT_BYTES = 20000;

const draftOut = (row: any) => ({ id: row.id, data: row.data, updatedAt: row.updated_at });

export async function listDrafts(req: NextRequest) {
  try {
    const { user } = await verifiedHost(req);
    const result = await adminDb().from("event_drafts").select("*").eq("host_id", user.id)
      .order("updated_at", { ascending: false }).limit(MAX_DRAFTS);
    return ok((dbResult({ data: result.data || [], error: result.error }) as any[]).map(draftOut));
  } catch (error) { return fail(error); }
}

export async function saveDraft(req: NextRequest) {
  try {
    const { user } = await verifiedHost(req);
    const body = await req.json();
    const data = body?.data;
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new ApiFailure("Invalid draft", 400);
    if (JSON.stringify(data).length > MAX_DRAFT_BYTES) throw new ApiFailure("This draft is too large to save", 413);
    if (typeof data.title !== "string" || !data.title.trim()) throw new ApiFailure("Add a title before saving a draft", 400);
    const db = adminDb();
    const now = new Date().toISOString();
    if (typeof body.id === "string" && body.id) {
      const row = dbResult(await db.from("event_drafts").update({ data, updated_at: now })
        .eq("id", body.id).eq("host_id", user.id).select("*").maybeSingle());
      if (!row) throw new ApiFailure("Draft not found", 404);
      return ok(draftOut(row));
    }
    const count = await db.from("event_drafts").select("id").eq("host_id", user.id).limit(MAX_DRAFTS);
    if (dbResult({ data: count.data || [], error: count.error }).length >= MAX_DRAFTS) {
      throw new ApiFailure(`You can keep up to ${MAX_DRAFTS} drafts. Delete one to save another.`, 409);
    }
    const row = dbResult(await db.from("event_drafts").insert({ host_id: user.id, data }).select("*").single());
    return ok(draftOut(row), 201);
  } catch (error) { return fail(error); }
}

export async function deleteDraft(req: NextRequest, id: string) {
  try {
    const { user } = await verifiedHost(req);
    dbResult(await adminDb().from("event_drafts").delete().eq("id", id).eq("host_id", user.id));
    return ok({ deleted: true });
  } catch (error) { return fail(error); }
}

// ---------------------------------------------------------------------------
// Cover photos
// ---------------------------------------------------------------------------
const COVER_BUCKET = "event-covers";
const MAX_COVER_BYTES = 2 * 1024 * 1024;
const MAX_THUMB_BYTES = 400 * 1024;

export function coverPhotoPrefix() {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/$/, "");
  return base ? `${base}/storage/v1/object/public/${COVER_BUCKET}/` : undefined;
}

export function imageType(bytes: Uint8Array): { mime: string; ext: string } | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return { mime: "image/png", ext: "png" };
  if (String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return { mime: "image/webp", ext: "webp" };
  return null;
}

export async function uploadCover(req: NextRequest) {
  try {
    const { user } = await verifiedHost(req);
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof Blob)) throw new ApiFailure("Choose an image", 400);
    if (file.size > MAX_COVER_BYTES) throw new ApiFailure("Images must be 2 MB or smaller", 413);
    await takeAction(user.id, "cover");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = imageType(bytes); // Trust the file's contents, not its name or declared type.
    if (!type) throw new ApiFailure("Use a JPEG, PNG or WebP image", 415);
    const path = `${user.id}/${crypto.randomUUID()}.${type.ext}`;
    const storage = adminDb().storage.from(COVER_BUCKET);
    const { error } = await storage.upload(path, bytes, { contentType: type.mime, upsert: false, cacheControl: "31536000" });
    if (error) throw new ApiFailure("The image could not be uploaded", 503);
    // The card-sized copy sits next to the cover as <name>-thumb.jpg. It is optional: cards fall
    // back to the cover when it is missing, so a bad or failed thumbnail never fails the upload.
    const thumb = form.get("thumb");
    if (thumb instanceof Blob && thumb.size <= MAX_THUMB_BYTES) {
      const thumbBytes = new Uint8Array(await thumb.arrayBuffer());
      if (imageType(thumbBytes)?.ext === "jpg") {
        await storage.upload(path.replace(/\.\w+$/, "-thumb.jpg"), thumbBytes, { contentType: "image/jpeg", upsert: false, cacheControl: "31536000" });
      }
    }
    return ok({ url: storage.getPublicUrl(path).data.publicUrl }, 201);
  } catch (error) { return fail(error); }
}

import crypto from "node:crypto";
import type { NextRequest } from "next/server";
import { adminDb, ApiFailure, dbResult } from "./config";
import { currentUser, ensureProfile, requireHostProfile } from "./auth";
import { fail, ok } from "./http";
import { takeAction } from "./limits";

/** Someone signed in with a finished profile, which is all hosting takes. */
async function currentHost(req: NextRequest) {
  const user = await currentUser(req);
  requireHostProfile(await ensureProfile(user));
  return { user };
}

// ---------------------------------------------------------------------------
// Drafts
// ---------------------------------------------------------------------------
const MAX_DRAFTS = 20;
const MAX_DRAFT_BYTES = 20000;

const draftOut = (row: any) => ({ id: row.id, data: row.data, updatedAt: row.updated_at });

export async function listDrafts(req: NextRequest) {
  try {
    const { user } = await currentHost(req);
    const result = await adminDb().from("event_drafts").select("*").eq("host_id", user.id)
      .order("updated_at", { ascending: false }).limit(MAX_DRAFTS);
    return ok((dbResult({ data: result.data || [], error: result.error }) as any[]).map(draftOut));
  } catch (error) { return fail(error); }
}

export async function saveDraft(req: NextRequest) {
  try {
    const { user } = await currentHost(req);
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
    const { user } = await currentHost(req);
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
    const { user } = await currentHost(req);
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

import type { NextRequest } from "next/server";
import { socialsOf } from "@/lib/socials";
import type { Person } from "@/types/domain";
import { adminDb, ApiFailure, dbResult } from "./config";
import { currentUser, ensureProfile, optionalUser, publicProfile } from "./auth";
import { fail, ok } from "./http";
import { imageType } from "./hosting";
import { indiaDate, publicEvent, publicName, withListingFacts } from "./feed";
import { takeAction } from "./limits";
import { alertTeamSoon, readReport, reportedMessage, reportText } from "./reports";

const AVATAR_BUCKET = "avatars";
const MAX_AVATAR_BYTES = 1024 * 1024;

const rows = (result: { data: any; error: any }): any[] => dbResult({ data: result.data || [], error: result.error });

/** True when either person has blocked the other. */
export async function blockedBetween(a: string, b: string) {
  const result = await adminDb().from("blocks").select("blocker_id")
    .or(`and(blocker_id.eq.${a},blocked_id.eq.${b}),and(blocker_id.eq.${b},blocked_id.eq.${a})`).limit(1);
  return rows(result).length > 0;
}

const validId = (id: string) => /^[\w-]{1,64}$/.test(id) ? id : (() => { throw new ApiFailure("Person not found", 404); })();

/** GET /people/:id — someone's public profile, with follow and block state for a signed-in viewer. */
export async function getPerson(req: NextRequest, rawId: string) {
  try {
    const id = validId(rawId);
    const db = adminDb();
    const viewer = await optionalUser(req);
    const user = dbResult(await db.from("users").select("id,name,avatar_url,bio,interests,host_verified,social_instagram,social_snapchat,social_linkedin,social_x").eq("id", id).maybeSingle());
    if (!user) throw new ApiFailure("Person not found", 404);
    const [attendedResult, followerResult, eventsResult, relation] = await Promise.all([
      db.rpc("mehfil_attended", { p_user_ids: [id] }),
      db.from("follows").select("follower_id", { count: "exact", head: true }).eq("host_id", id),
      user.host_verified
        ? db.from("events").select("*").eq("host_id", id).eq("status", "published").gte("date", indiaDate())
          .order("date", { ascending: true }).order("time", { ascending: true }).limit(12)
        : { data: [], error: null },
      viewer && viewer.id !== id ? Promise.all([
        db.from("follows").select("host_id").eq("follower_id", viewer.id).eq("host_id", id).maybeSingle(),
        db.from("blocks").select("blocked_id").eq("blocker_id", viewer.id).eq("blocked_id", id).maybeSingle(),
        db.from("blocks").select("blocker_id").eq("blocker_id", id).eq("blocked_id", viewer.id).maybeSingle(),
      ]) : null,
    ]);
    if (followerResult.error) dbResult({ data: null, error: followerResult.error });
    const upcoming = await withListingFacts(rows(eventsResult).map(publicEvent));
    const facts = upcoming[0]?.hostInfo;
    // Host stats come with any listing; a host with nothing upcoming still has a track record.
    const stats = facts || (user.host_verified ? (await hostStats(id)) : null);
    const person: Person = {
      id: user.id, name: publicName(user.name), avatar: user.avatar_url || undefined, bio: user.bio || undefined,
      interests: user.interests || [], host: Boolean(user.host_verified),
      // Public, like the photo and bio; left out for someone this person has blocked.
      socials: relation && dbResult(relation[2]) ? {} : socialsOf(user),
      attended: (rows(attendedResult)[0]?.attended as number | undefined) ?? 0,
      hosted: stats?.hosted ?? 0, rating: stats?.rating, ratingCount: stats?.ratingCount ?? 0,
      followers: followerResult.count || 0, upcoming,
      ...(relation ? { following: Boolean(dbResult(relation[0])), blockedByMe: Boolean(dbResult(relation[1])) } : {}),
    };
    return ok(person);
  } catch (error) { return fail(error); }
}

/** Gatherings hosted and rating for a host with no upcoming listing, from their most recent one. */
async function hostStats(hostId: string) {
  const last = dbResult(await adminDb().from("events").select("*").eq("host_id", hostId).order("date", { ascending: false }).limit(1).maybeSingle());
  if (!last) return null;
  const [withFacts] = await withListingFacts([publicEvent(last)]);
  return withFacts.hostInfo || null;
}

/** POST/DELETE /people/:id/follow — follow a host to hear about their new gatherings. */
export async function setFollow(req: NextRequest, rawId: string, follow: boolean) {
  try {
    const user = await currentUser(req);
    const id = validId(rawId);
    if (id === user.id) throw new ApiFailure("You can't follow yourself", 400);
    const db = adminDb();
    if (follow) {
      const host = dbResult(await db.from("users").select("host_verified").eq("id", id).maybeSingle());
      if (!host?.host_verified) throw new ApiFailure("Only hosts can be followed", 400);
      if (await blockedBetween(user.id, id)) throw new ApiFailure("You can't follow this person", 403);
      await takeAction(user.id, "follow");
      dbResult(await db.from("follows").upsert({ follower_id: user.id, host_id: id }, { onConflict: "follower_id,host_id", ignoreDuplicates: true }));
    } else {
      dbResult(await db.from("follows").delete().eq("follower_id", user.id).eq("host_id", id));
    }
    return ok({ following: follow });
  } catch (error) { return fail(error); }
}

/**
 * POST/DELETE /people/:id/block. A blocked person can't ask to join your gatherings, their
 * messages are hidden from you, and any follow between you ends. They are not told.
 */
export async function setBlock(req: NextRequest, rawId: string, block: boolean) {
  try {
    const user = await currentUser(req);
    const id = validId(rawId);
    if (id === user.id) throw new ApiFailure("You can't block yourself", 400);
    const db = adminDb();
    if (block) {
      const exists = dbResult(await db.from("users").select("id").eq("id", id).maybeSingle());
      if (!exists) throw new ApiFailure("Person not found", 404);
      await takeAction(user.id, "block");
      dbResult(await db.from("blocks").upsert({ blocker_id: user.id, blocked_id: id }, { onConflict: "blocker_id,blocked_id", ignoreDuplicates: true }));
      dbResult(await db.from("follows").delete()
        .or(`and(follower_id.eq.${user.id},host_id.eq.${id}),and(follower_id.eq.${id},host_id.eq.${user.id})`));
    } else {
      dbResult(await db.from("blocks").delete().eq("blocker_id", user.id).eq("blocked_id", id));
    }
    return ok({ blocked: block });
  } catch (error) { return fail(error); }
}

type ReportDeps = { db?: () => any; currentUser?: typeof currentUser; takeAction?: typeof takeAction; alertTeam?: typeof alertTeamSoon };

/** POST /people/:id/report { category, reason, messageId? } — a concern about a person, or one of their messages, into the private review queue. */
export async function reportPerson(req: NextRequest, rawId: string, deps: ReportDeps = {}) {
  try {
    const user = await (deps.currentUser ?? currentUser)(req);
    const id = validId(rawId);
    if (id === user.id) throw new ApiFailure("You can't report yourself", 400);
    const body = await req.json();
    const report = readReport(body, "person");
    const db = (deps.db ?? adminDb)();
    await (deps.takeAction ?? takeAction)(user.id, "report", db);
    const exists = dbResult(await db.from("users").select("id").eq("id", id).maybeSingle());
    if (!exists) throw new ApiFailure("Person not found", 404);
    const message = body.messageId ? await reportedMessage(db, String(body.messageId), user.id, id) : null;
    const text = reportText(report, message?.text);
    // Naming the gathering also keeps its chat from being deleted while the report is open.
    const saved = dbResult(await db.from("reports").insert({ user_id: user.id, target_user_id: id, ...(message ? { event_id: message.eventId } : {}), reason: text }).select("id,status,created_at").single()) as any;
    (deps.alertTeam ?? alertTeamSoon)({ id: saved.id, label: report.label, text, reporterId: user.id, personId: id, eventId: message?.eventId });
    return ok(saved, 201);
  } catch (error) { return fail(error); }
}

/** POST /uploads/avatar — set the signed-in person's profile photo. DELETE removes it. */
export async function uploadAvatar(req: NextRequest) {
  try {
    const user = await currentUser(req);
    const profile = await ensureProfile(user);
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof Blob)) throw new ApiFailure("Choose a photo", 400);
    if (file.size > MAX_AVATAR_BYTES) throw new ApiFailure("Photos must be 1 MB or smaller", 413);
    await takeAction(user.id, "avatar");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = imageType(bytes); // Trust the file's contents, not its name or declared type.
    if (!type) throw new ApiFailure("Use a JPEG, PNG or WebP photo", 415);
    const storage = adminDb().storage.from(AVATAR_BUCKET);
    const path = `${user.id}/${crypto.randomUUID()}.${type.ext}`;
    const { error } = await storage.upload(path, bytes, { contentType: type.mime, upsert: false, cacheControl: "31536000" });
    if (error) throw new ApiFailure("The photo could not be uploaded", 503);
    const url = storage.getPublicUrl(path).data.publicUrl;
    const saved = dbResult(await adminDb().from("users").update({ avatar_url: url }).eq("id", user.id).select("*").single());
    await removeStoredAvatar(profile.avatar_url, user.id);
    return ok(publicProfile(saved), 201);
  } catch (error) { return fail(error); }
}

export async function deleteAvatar(req: NextRequest) {
  try {
    const user = await currentUser(req);
    const profile = await ensureProfile(user);
    const saved = dbResult(await adminDb().from("users").update({ avatar_url: null }).eq("id", user.id).select("*").single());
    await removeStoredAvatar(profile.avatar_url, user.id);
    return ok(publicProfile(saved));
  } catch (error) { return fail(error); }
}

/** Deletes an earlier photo from storage, only if it is one of this person's own files. */
async function removeStoredAvatar(url: string | null | undefined, userId: string) {
  const marker = `/storage/v1/object/public/${AVATAR_BUCKET}/`;
  const path = url?.includes(marker) ? decodeURIComponent(url.split(marker)[1]) : "";
  if (path.startsWith(`${userId}/`)) await adminDb().storage.from(AVATAR_BUCKET).remove([path]).catch(() => undefined);
}

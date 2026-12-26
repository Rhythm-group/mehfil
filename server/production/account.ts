import { NextResponse, type NextRequest } from "next/server";
import { adminDb, ApiFailure, dbResult } from "./config";
import { currentUser, ensureProfile } from "./auth";
import { fail, ok } from "./http";
import { takeAction } from "./limits";

const rows = (result: { data: any; error: any }): any[] => dbResult({ data: result.data || [], error: result.error });

/**
 * GET /users/me/export — everything Mehfil holds about the signed-in person, as a JSON file.
 * Only their own data: other people appear by first name where the person could already see them.
 */
export async function exportMyData(req: NextRequest) {
  try {
    const user = await currentUser(req);
    await takeAction(user.id, "export");
    const profile = await ensureProfile(user);
    const db = adminDb();
    const [requests, hosted, messages, reviews, reports, notifications, follows, blocks, verification, pushes, upi] = await Promise.all([
      db.from("requests").select("status,note,answers,seats,checked_in,checked_in_at,created_at,payment_status,payment_amount,payment_online,payment_charge_paise,payment_due_at,payment_received_at,payment_refunded_at,refund_amount_paise,event:events(title,date,time,area,city)").eq("user_id", user.id),
      db.from("events").select("title,category,description,rules,date,time,end_time,area,city,address,capacity,price_inr,status,created_at").eq("host_id", user.id),
      db.from("messages").select("text,created_at,deleted_at,event:events(title,date)").eq("user_id", user.id),
      db.from("reviews").select("rating,tags,created_at,event:events(title,date)").eq("from_user_id", user.id),
      db.from("reports").select("reason,status,created_at").eq("user_id", user.id),
      db.from("notifications").select("kind,data,created_at,read_at").eq("user_id", user.id),
      db.from("follows").select("created_at,host:users!host_id(name)").eq("follower_id", user.id),
      db.from("blocks").select("created_at,person:users!blocked_id(name)").eq("blocker_id", user.id),
      db.from("host_verifications").select("document_type,id_masked,full_name,verified_at").eq("user_id", user.id).maybeSingle(),
      db.from("push_subscriptions").select("created_at,last_success_at").eq("user_id", user.id),
      db.from("host_gateway_accounts").select("provider,account_id,status,mode,connected_at").eq("user_id", user.id).maybeSingle(),
    ]);
    const first = (name?: string) => (name || "").split(" ")[0] || null;
    const data = {
      exportedAt: new Date().toISOString(),
      about: "Everything Mehfil holds about your account. Other people appear by first name only.",
      profile: {
        name: profile.name, phone: profile.phone,
        email: profile.email.endsWith("@placeholder.invalid") ? null : profile.email,
        emailConfirmed: Boolean(profile.email_verified_at), dateOfBirth: profile.dob, about: profile.bio,
        interests: profile.interests, photo: profile.avatar_url,
        socials: { instagram: profile.social_instagram, snapchat: profile.social_snapchat, linkedin: profile.social_linkedin, x: profile.social_x }, emailSettings: profile.email_prefs, createdAt: profile.created_at,
      },
      hostVerification: dbResult(verification),
      connectedPaymentAccount: dbResult(upi),
      requests: rows(requests), gatheringsHosted: rows(hosted),
      messages: rows(messages).map((m) => ({ ...m, text: m.deleted_at ? null : m.text })),
      reviewsYouWrote: rows(reviews), reportsYouMade: rows(reports), notifications: rows(notifications),
      hostsYouFollow: rows(follows).map((f) => ({ host: first(f.host?.name), since: f.created_at })),
      peopleYouBlocked: rows(blocks).map((b) => ({ person: first(b.person?.name), since: b.created_at })),
      phonesWithNotifications: rows(pushes),
    };
    return new NextResponse(JSON.stringify(data, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="mehfil-data-${new Date().toISOString().slice(0, 10)}.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) { return fail(error); }
}

/** Removes every file in a storage folder (a person's photos or cover images). */
async function emptyFolder(bucket: string, folder: string) {
  const storage = adminDb().storage.from(bucket);
  const { data } = await storage.list(folder, { limit: 1000 });
  const paths = (data || []).map((file: { name: string }) => `${folder}/${file.name}`);
  if (paths.length) await storage.remove(paths);
}

/**
 * POST /users/me/delete { confirm: "DELETE" } — deletes the account. Upcoming gatherings they host
 * are cancelled and their places given up (everyone affected is told), then their data, photos
 * and sign-in are removed.
 */
export async function deleteMyAccount(req: NextRequest) {
  try {
    const user = await currentUser(req);
    const body = await req.json().catch(() => ({}));
    if (body?.confirm !== "DELETE") throw new ApiFailure("Type DELETE to confirm", 400);
    const db = adminDb();
    const result = dbResult(await db.rpc("mehfil_delete_account", { p_user_id: user.id }));
    // The account is gone; files and the sign-in are cleaned up after. A failure here is logged,
    // not shown, since the person's data has already been deleted.
    await Promise.all([emptyFolder("avatars", user.id), emptyFolder("event-covers", user.id)]).catch((error) =>
      console.error("[account] files not removed", error));
    const { error } = await db.auth.admin.deleteUser(user.id);
    if (error) console.error(`[account] sign-in not removed: ${error.message}`);
    return ok({ deleted: true, ...result });
  } catch (error) { return fail(error); }
}

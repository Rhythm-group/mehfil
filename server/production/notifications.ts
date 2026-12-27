import { after, NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { pathFor } from "@/components/live/routes";
import { noticeCopy, noticeDetails, prefsOf, type EmailCategory, type NoticeData } from "@/lib/notification-copy";
import type { AppNotification } from "@/types/domain";
import { adminDb, ApiFailure, dbResult } from "./config";
import { currentUser, ensureProfile } from "./auth";
import { fail, ok } from "./http";
import { emailConfig, emailEnabled, readUnsubscribeToken, readVerificationToken, sendEmail, unsubscribeToken, emailVerificationToken, verifyWebhook } from "./email";
import { renderEmail } from "./email-templates";
import { reportError } from "./report-error";
import { payLinkFor } from "./gateway";
import { pushConfig, sendPush, validPushEndpoint } from "./push";
import { takeAction, takeKeyedAction } from "./limits";

const BATCH = 50;
const MAX_ATTEMPTS = 5;
const STALE_DAYS = 3;
const VERIFY_COOLDOWN_MS = 60_000;
const BEFORE_START = new Set(["reminder_eve", "reminder_day", "host_summary"]);
const NEEDS_PLACE = new Set(["reminder_eve", "reminder_day", "feedback"]);

const REASONS: Record<EmailCategory, string> = {
  updates: "You're getting this because you asked to join or host a gathering on Mehfil.",
  reminders: "You're getting this because you have a place at this gathering on Mehfil.",
  hostAlerts: "You're getting this because you host this gathering on Mehfil.",
  followedHosts: "You're getting this because you follow this host on Mehfil.",
};

const rows = (result: { data: any; error: any }): any[] => dbResult({ data: result.data || [], error: result.error });

/** Gathering start as a time, from its IST date and time. */
const startsAt = (event: { date: string; time: string }) => Date.parse(`${event.date}T${event.time}:00+05:30`);

type Outcome = { status: "sent" } | { status: "skipped" | "failed"; error: string } | { status: "retry"; error: string };

/** Sends due emails from the outbox. Returns how many notices were handled. */
async function drainOutbox(maxBatches = 5) {
  const db = adminDb();
  const config = emailConfig();
  let handled = 0;
  for (let batch = 0; batch < maxBatches; batch++) {
    const claimed = rows(await db.rpc("mehfil_claim_emails", { p_limit: BATCH }));
    if (!claimed.length) break;
    handled += claimed.length;
    // Phones first, once per notice (its first claim), whether or not email is switched on.
    await pushNotices(claimed.filter((n) => n.in_app && n.email_attempts === 1));
    if (!config) {
      // Without an email service the notices stay in the app only. They are not kept for later,
      // so switching email on never sends a backlog of stale messages.
      dbResult(await db.from("notifications").update({ email_status: "skipped", email_error: "Email is not configured" })
        .in("id", claimed.map((n) => n.id)));
      continue;
    }
    const userIds = [...new Set(claimed.map((n) => n.user_id))];
    const eventIds = [...new Set(claimed.map((n) => n.event_id).filter(Boolean))];
    const [userResult, eventResult, placeResult] = await Promise.all([
      db.from("users").select("id,name,email,email_verified_at,email_suppressed_at,email_prefs").in("id", userIds),
      eventIds.length ? db.from("events").select("id,title,date,time,status").in("id", eventIds) : { data: [], error: null },
      eventIds.length ? db.from("requests").select("id,event_id,user_id,status,payment_status").in("event_id", eventIds).in("user_id", userIds) : { data: [], error: null },
    ]);
    const users = new Map(rows(userResult).map((u) => [u.id, u]));
    const events = new Map(rows(eventResult).map((e) => [e.id, e]));
    const places = new Map(rows(placeResult).map((r) => [`${r.event_id}:${r.user_id}`, r]));

    await Promise.all(claimed.map(async (notice): Promise<void> => {
      const outcome = await deliver(notice, users.get(notice.user_id), notice.event_id ? events.get(notice.event_id) : null,
        places.get(`${notice.event_id}:${notice.user_id}`), config.site);
      const update = outcome.status === "sent" ? { email_status: "sent", email_sent_at: new Date().toISOString(), email_error: null }
        : outcome.status === "retry" && notice.email_attempts < MAX_ATTEMPTS
          ? { email_status: "pending", email_error: outcome.error, email_send_after: new Date(Date.now() + 2 ** notice.email_attempts * 60_000).toISOString() }
          : { email_status: outcome.status === "retry" ? "failed" : outcome.status, email_error: outcome.error };
      const { error } = await db.from("notifications").update(update).eq("id", notice.id);
      if (error) console.error(`[notifications] could not record ${notice.id}: ${error.message}`);
    }));
  }
  return handled;
}

/** Sends notices to the phones of people who switched notifications on there. */
async function pushNotices(notices: any[]) {
  if (!notices.length || !pushConfig()) return;
  const db = adminDb();
  const userIds = [...new Set(notices.map((n) => n.user_id))];
  const [subscriptionResult, userResult] = await Promise.all([
    db.from("push_subscriptions").select("endpoint,user_id,p256dh,auth").in("user_id", userIds),
    db.from("users").select("id,email_prefs").in("id", userIds),
  ]);
  const subscriptions = rows(subscriptionResult);
  const prefs = new Map(rows(userResult).map((u) => [u.id, prefsOf(u)]));
  const gone: string[] = [];
  const delivered: string[] = [];
  await Promise.all(notices.flatMap((notice) => {
    const copy = noticeCopy(notice.kind, notice.data as NoticeData);
    if (!prefs.get(notice.user_id)?.[copy.category]) return [];
    const message = { title: copy.title, body: copy.body, url: notice.event_id ? pathFor(copy.view, notice.event_id) : pathFor("discover"), tag: `${notice.kind}:${notice.event_id || notice.id}` };
    return subscriptions.filter((sub) => sub.user_id === notice.user_id).map(async (sub) => {
      const result = await sendPush(sub, message);
      if (result === "gone") gone.push(sub.endpoint);
      if (result === "sent") delivered.push(sub.endpoint);
    });
  }));
  if (gone.length) await db.from("push_subscriptions").delete().in("endpoint", gone);
  if (delivered.length) await db.from("push_subscriptions").update({ last_success_at: new Date().toISOString() }).in("endpoint", [...new Set(delivered)]);
}

/** POST /push/subscription — this phone wants notifications. DELETE — it doesn't any more. */
export async function savePushSubscription(req: NextRequest) {
  try {
    const user = await currentUser(req);
    if (!pushConfig()) throw new ApiFailure("Phone notifications aren't switched on yet", 503);
    const body = await req.json();
    const endpoint = body?.endpoint;
    const p256dh = body?.keys?.p256dh;
    const auth = body?.keys?.auth;
    if (!validPushEndpoint(endpoint) || typeof p256dh !== "string" || typeof auth !== "string"
      || Buffer.from(p256dh, "base64url").length !== 65 || Buffer.from(auth, "base64url").length !== 16) {
      throw new ApiFailure("Invalid subscription", 400);
    }
    const db = adminDb();
    // A phone belongs to whoever is signed in on it now.
    dbResult(await db.from("push_subscriptions").upsert({ endpoint, user_id: user.id, p256dh, auth }, { onConflict: "endpoint" }));
    // Keep the ten most recent phones and browsers per person.
    const mine = rows(await db.from("push_subscriptions").select("endpoint").eq("user_id", user.id).order("created_at", { ascending: false }));
    if (mine.length > 10) await db.from("push_subscriptions").delete().in("endpoint", mine.slice(10).map((m) => m.endpoint));
    return ok({ subscribed: true });
  } catch (error) { return fail(error); }
}

export async function deletePushSubscription(req: NextRequest) {
  try {
    const user = await currentUser(req);
    const body = await req.json();
    if (typeof body?.endpoint !== "string") throw new ApiFailure("Invalid subscription", 400);
    dbResult(await adminDb().from("push_subscriptions").delete().eq("endpoint", body.endpoint).eq("user_id", user.id));
    return ok({ subscribed: false });
  } catch (error) { return fail(error); }
}

/** Notices whose button should open the guest's payment page when a payment is still due. */
const PAY_NOW = new Set(["approved", "promoted", "payment_reminder"]);

async function deliver(notice: any, user: any, event: any, placeRow: { id: string; status: string; payment_status: string | null } | undefined, site: string): Promise<Outcome> {
  const place = placeRow?.status;
  if (!user || !user.email || user.email.endsWith("@placeholder.invalid")) return { status: "skipped", error: "No email address" };
  if (!user.email_verified_at) return { status: "skipped", error: "Email not confirmed" };
  if (user.email_suppressed_at) return { status: "skipped", error: "Address bounced or reported spam" };
  const copy = noticeCopy(notice.kind, notice.data as NoticeData);
  if (!prefsOf(user)[copy.category]) return { status: "skipped", error: "Turned off in settings" };
  if (notice.event_id && !event) return { status: "skipped", error: "Gathering no longer exists" };
  // A notice whose gathering was deleted (its host deleted their account) keeps only what's still true.
  if (!event && (BEFORE_START.has(notice.kind) || NEEDS_PLACE.has(notice.kind))) return { status: "skipped", error: "Gathering no longer exists" };
  if (BEFORE_START.has(notice.kind) && (event.status !== "published" || startsAt(event) <= Date.now())) {
    return { status: "skipped", error: "Gathering started or was cancelled" };
  }
  if (NEEDS_PLACE.has(notice.kind) && place !== "approved") return { status: "skipped", error: "No longer has a place" };
  if (Date.parse(notice.created_at) < Date.now() - STALE_DAYS * 86400_000) return { status: "skipped", error: "Out of date" };

  const email = renderEmail({
    title: copy.title, body: copy.body,
    details: copy.showDetails ? noticeDetails(notice.data) : undefined,
    cta: notice.event_id ? { label: copy.cta, url: (PAY_NOW.has(notice.kind) && placeRow?.status === "approved" && placeRow.payment_status === "due" && payLinkFor(placeRow.id)) || `${site}${pathFor(copy.view, notice.event_id)}` }
      : { label: "Find a gathering", url: `${site}${pathFor("discover")}` },
    reason: REASONS[copy.category], settingsUrl: `${site}/signin/`,
    unsubscribe: { url: `${site}/email/unsubscribe/?token=${encodeURIComponent(unsubscribeToken(user.id, copy.category))}`, category: copy.category },
  });
  const result = await sendEmail({
    to: user.email, ...email, idempotencyKey: `notice-${notice.id}`,
    unsubscribeUrl: `${site}/api/v1/email/unsubscribe/?token=${encodeURIComponent(unsubscribeToken(user.id, copy.category))}`,
  });
  return result.ok ? { status: "sent" } : result.retry ? { status: "retry", error: result.error } : { status: "failed", error: result.error };
}

/** After an action that queues notices, send them once the response has gone out. */
export function sendQueuedSoon() {
  after(async () => {
    try { await drainOutbox(2); } catch (error) { console.error("[notifications] send failed", error); reportError(error, "notifications"); }
  });
}

/** Routes the database schedule wakes (pg_cron + pg_net) carry the shared MEHFIL_CRON_SECRET. */
export function requireCronSecret(req: NextRequest) {
  const secret = process.env.MEHFIL_CRON_SECRET?.trim();
  const given = req.headers.get("authorization")?.replace(/^Bearer /, "") || "";
  if (!secret || given.length !== secret.length || !timingSafeEqual(Buffer.from(given), Buffer.from(secret))) {
    throw new ApiFailure("Unauthorized", 401);
  }
}

/** POST /notifications/send — called every few minutes by the database schedule. */
export async function sendRoute(req: NextRequest) {
  try {
    requireCronSecret(req);
    return ok({ handled: await drainOutbox() });
  } catch (error) { return fail(error); }
}

/** The latest in-app notices for the signed-in user, for /state. */
export async function userNotifications(userId: string): Promise<AppNotification[]> {
  const result = await adminDb().from("notifications").select("id,kind,event_id,data,read_at,created_at")
    .eq("user_id", userId).eq("in_app", true).order("created_at", { ascending: false }).limit(20);
  return rows(result).map((n) => ({ id: n.id, kind: n.kind, eventId: n.event_id || "", data: n.data, read: Boolean(n.read_at), createdAt: n.created_at }));
}

/** POST /notifications/read — marks all of the user's notices read. */
export async function markRead(req: NextRequest) {
  try {
    const user = await currentUser(req);
    dbResult(await adminDb().from("notifications").update({ read_at: new Date().toISOString() })
      .eq("user_id", user.id).is("read_at", null));
    return ok({ read: true });
  } catch (error) { return fail(error); }
}

// ---------------------------------------------------------------------------
// Confirming an address
// ---------------------------------------------------------------------------
export async function sendVerificationEmail(user: { id: string; name: string; email: string }) {
  const config = emailConfig();
  if (!config) throw new ApiFailure("Email isn't switched on yet", 503);
  const link = `${config.site}/api/v1/email/verify/?token=${encodeURIComponent(emailVerificationToken(user.id, user.email))}`;
  const first = user.name && user.name !== "New member" ? user.name.split(" ")[0] : "";
  const email = renderEmail({
    title: "Confirm your email for Mehfil",
    body: `${first ? `Hi ${first}, confirm` : "Confirm"} that this is your address so we can tell you when hosts reply and remind you before your gatherings. The link works for 3 days.`,
    cta: { label: "Confirm email", url: link },
    reason: "You're getting this because this address was added to a Mehfil account. If that wasn't you, you can ignore this email.",
    settingsUrl: `${config.site}/signin/#notifications`,
  });
  const result = await sendEmail({ to: user.email, ...email });
  if (!result.ok) {
    console.error(`[notifications] confirmation email failed: ${result.error}`);
    throw new ApiFailure("The confirmation email couldn't be sent. Try again in a few minutes.", 503);
  }
  dbResult(await adminDb().from("users").update({ email_verification_sent_at: new Date().toISOString() }).eq("id", user.id));
}

/** POST /users/me/email-verification — send (or resend) the confirmation link. */
export async function requestVerification(req: NextRequest) {
  try {
    const profile = await ensureProfile(await currentUser(req));
    if (!profile.email || profile.email.endsWith("@placeholder.invalid")) throw new ApiFailure("Add your email first", 400);
    if (profile.email_verified_at) return ok({ sent: false, verified: true });
    if (profile.email_verification_sent_at && Date.parse(profile.email_verification_sent_at) > Date.now() - VERIFY_COOLDOWN_MS) {
      throw new ApiFailure("We just sent a link. Check your inbox, or try again in a minute.", 429);
    }
    if (!emailEnabled()) throw new ApiFailure("Email isn't switched on yet", 503);
    const recipient = profile.email.trim().toLowerCase();
    await takeAction(profile.id, "emailVerify");
    await takeKeyedAction("email_recipient", recipient, 5, 3_600, "Too many confirmation emails have been sent to this address recently. Try again later.");
    await sendVerificationEmail(profile);
    return ok({ sent: true, verified: false });
  } catch (error) { return fail(error); }
}

/** GET /email/verify?token= — the link in the confirmation email. */
export async function confirmEmail(req: NextRequest) {
  const site = emailConfig()?.site || req.nextUrl.origin;
  const back = (result: string) => NextResponse.redirect(`${site}/signin/?email=${result}`, 303);
  try {
    const token = readVerificationToken(req.nextUrl.searchParams.get("token") || "");
    if (!token) return back("link-expired");
    const user = dbResult(await adminDb().from("users").select("id,email").eq("id", token.userId).maybeSingle());
    if (!user || !token.matches(user.email)) return back("link-expired");
    dbResult(await adminDb().from("users").update({ email_verified_at: new Date().toISOString(), email_suppressed_at: null }).eq("id", user.id));
    return back("confirmed");
  } catch (error) {
    console.error("[notifications] confirming email failed", error);
    return back("error");
  }
}

// ---------------------------------------------------------------------------
// Unsubscribing
// ---------------------------------------------------------------------------
async function stopCategory(userId: string, category: EmailCategory) {
  const user = dbResult(await adminDb().from("users").select("email_prefs").eq("id", userId).maybeSingle());
  if (!user) return false;
  dbResult(await adminDb().from("users").update({ email_prefs: { ...prefsOf(user), [category]: false } }).eq("id", userId));
  return true;
}

/**
 * POST /email/unsubscribe?token= — the one-click unsubscribe email apps send (RFC 8058), and the
 * confirmation button on the unsubscribe page. Never on GET, so link scanners can't unsubscribe anyone.
 */
export async function unsubscribe(req: NextRequest) {
  const token = readUnsubscribeToken(req.nextUrl.searchParams.get("token") || "");
  // The page's form sends from=page; email apps send "List-Unsubscribe=One-Click".
  const fromPage = new URLSearchParams(await req.text().catch(() => "")).get("from") === "page";
  try {
    if (!token || !(await stopCategory(token.userId, token.category))) throw new ApiFailure("This unsubscribe link isn't valid", 400);
    if (fromPage) return NextResponse.redirect(`${emailConfig()?.site || req.nextUrl.origin}/email/unsubscribe/?done=${token.category}`, 303);
    return ok({ unsubscribed: token.category });
  } catch (error) { return fail(error); }
}

/** POST /email/webhook — Resend reports bounces and spam complaints; stop emailing those addresses. */
export async function emailWebhook(req: NextRequest) {
  try {
    const body = await req.text();
    const valid = verifyWebhook(body, {
      id: req.headers.get("svix-id"), timestamp: req.headers.get("svix-timestamp"), signature: req.headers.get("svix-signature"),
    });
    if (!valid) throw new ApiFailure("Invalid signature", 401);
    const payload = JSON.parse(body);
    if (payload?.type === "email.bounced" || payload?.type === "email.complained") {
      const addresses: string[] = (Array.isArray(payload.data?.to) ? payload.data.to : [payload.data?.to]).filter((a: unknown): a is string => typeof a === "string");
      for (const address of addresses) {
        // Case-insensitive exact match: escape the characters ilike treats as wildcards.
        const exact = address.trim().replace(/[\\%_]/g, "\\$&");
        dbResult(await adminDb().from("users").update({ email_suppressed_at: new Date().toISOString() }).ilike("email", exact));
      }
    }
    return ok({ received: true });
  } catch (error) { return fail(error); }
}

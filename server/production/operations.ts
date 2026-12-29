import { after, type NextRequest } from "next/server";
import { createHash } from "node:crypto";
import { dbEventToDomain, dbRequestToDomain, dbReviewToDomain, domainEventToDbInsert } from "@/server/db/mappers";
import { validateEvent } from "@/lib/event-validation";
import { findCity } from "@/lib/cities";
import type { Event, Request, State } from "@/types/domain";
import { adminDb, allRows, ApiFailure, DB_ROWS, dbResult, requireText } from "./config";
import { currentUser, ensureProfile, optionalUser, publicProfile, requireHostProfile } from "./auth";
import { fail, ok, okPublic } from "./http";
import { coverPhotoPrefix } from "./hosting";
import { sendQueuedSoon, sendVerificationEmail, userNotifications } from "./notifications";
import { emailEnabled } from "./email";
import { prefsOf, type EmailPrefs } from "@/lib/notification-copy";
import { categoryMembers } from "@/lib/live-categories";
import { parseSocial, SOCIAL_NETWORKS } from "@/lib/socials";
import { blockedBetween } from "./people";
import { takeAction, takeKeyedAction } from "./limits";
import { feedCities, HIDDEN_ADDRESS, indiaDate, indiaTime, publicFeed, withListingFacts } from "./feed";
import { paymentOf } from "./payments";
import { alertTeamSoon, readReport, reportText } from "./reports";
import { hostCanTakePayments, paymentWorkSoon } from "./gateway";

export type OpsDeps = {
  db?: () => any;
  currentUser?: typeof currentUser;
  ensureProfile?: typeof ensureProfile;
  rpc?: (name: string, args: Record<string, unknown>) => Promise<any>;
  blockedBetween?: typeof blockedBetween;
  takeAction?: typeof takeAction;
  takeKeyedAction?: typeof takeKeyedAction;
  sendQueuedSoon?: typeof sendQueuedSoon;
  sendVerificationEmail?: typeof sendVerificationEmail;
  emailEnabled?: typeof emailEnabled;
  hostCanTakePayments?: typeof hostCanTakePayments;
  alertTeam?: typeof alertTeamSoon;
};

async function readJsonObject(req: NextRequest, optional = false): Promise<Record<string, any>> {
  const raw = await req.text();
  if (!raw.trim()) {
    if (optional) return {};
    throw new ApiFailure("Invalid request body", 400);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ApiFailure("Invalid request body", 400);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new ApiFailure("Invalid request body", 400);
  }
  return parsed as Record<string, any>;
}

function ageOn(dateOfBirth: string, onDate: string) {
  return Number(onDate.slice(0, 4)) - Number(dateOfBirth.slice(0, 4))
    - (onDate.slice(5) < dateOfBirth.slice(5) ? 1 : 0);
}

function visibleEvent(row: any, userId?: string, approved = false): Event {
  const event = dbEventToDomain(row);
  const showVenue = Boolean(userId && (row.host_id === userId || (approved && row.date === indiaDate())));
  return {
    ...event,
    address: showVenue ? event.address : HIDDEN_ADDRESS,
    venuePoint: showVenue ? event.venuePoint : undefined,
  };
}

function visibleRequest(row: any): Request {
  const req = dbRequestToDomain(row);
  const active = ["pending", "approved", "waitlisted"].includes(req.status);
  return {
    ...req,
    token: req.status === "approved" ? req.token : "",
    ticketCode: req.status === "approved" ? row.ticket_code || undefined : undefined,
    checkedIn: row.checked_in,
    friendToken: active && row.friend_token ? row.friend_token : undefined,
    payment: paymentOf(row),
  };
}

/** One-way fingerprints of a guest's QR token and entry code. The host's phone matches a scanned
 *  pass against these offline without ever receiving the pass itself. */
function passHashes(row: any) {
  return [row.token, row.ticket_code].filter(Boolean).map((pass: string) => createHash("sha256").update(pass).digest("hex"));
}

/** First names of the other person in each party: the inviter for a friend, the friend for a guest. */
async function partnerNames(own: any[]) {
  const names = new Map<string, string>();
  const inviterIds = own.filter((r) => r.companion_of).map((r) => r.companion_of);
  const partyIds = own.filter((r) => !r.companion_of && r.seats === 2 && !r.friend_token).map((r) => r.id);
  if (!inviterIds.length && !partyIds.length) return names;
  const filters = [inviterIds.length && `id.in.(${inviterIds.join(",")})`, partyIds.length && `companion_of.in.(${partyIds.join(",")})`].filter(Boolean).join(",");
  const result = await adminDb().from("requests").select("id,companion_of,status,person:users!user_id(name)").or(filters);
  for (const row of (dbResult({ data: result.data || [], error: result.error }) as any[])) {
    const first = (row.person?.name || "").split(" ")[0] || "your friend";
    const mine = own.find((r) => r.companion_of === row.id);
    if (mine) names.set(mine.id, first);
    if (row.companion_of && ["pending", "approved", "waitlisted"].includes(row.status)) names.set(row.companion_of, first);
  }
  return names;
}

/** A request as its host sees it: no pass, and no +1 invite code (that link is the guest's to send). */
function hostRequest(row: any): Request {
  return { ...visibleRequest(row), token: "", ticketCode: undefined, friendToken: undefined, payment: paymentOf(row) };
}

async function rpc(name: string, args: Record<string, unknown>) {
  const result = await (adminDb() as any).rpc(name, args);
  return dbResult(result) as any;
}

/**
 * GET /state — the signed-in user's own data only: gatherings they host (with requests and guest
 * names) and gatherings they asked to join. The public feed is GET /events, which a CDN can share.
 * Two queries, run in parallel, with related rows joined in.
 */
export async function state(req: NextRequest) {
  try {
    const user = await optionalUser(req);
    const empty: State = { events: [], requests: [], notifications: [], following: [], blocked: [] };
    if (!user) return okPublic(empty);
    const db = adminDb();
    const [ownResult, hostedResult, notifications, followResult, blockResult] = await Promise.all([
      db.from("requests").select("*, event:events(*)").eq("user_id", user.id)
        .order("created_at", { ascending: false }).limit(200),
      db.from("events").select("*, requests(*, guest:users!user_id(name,avatar_url,bio))").eq("host_id", user.id)
        .order("date", { ascending: false }).limit(100),
      userNotifications(user.id),
      db.from("follows").select("host_id").eq("follower_id", user.id).limit(500),
      db.from("blocks").select("blocked_id, person:users!blocked_id(name)").eq("blocker_id", user.id).limit(500),
    ]);
    const own: any[] = dbResult({ data: ownResult.data || [], error: ownResult.error });
    const hosted: any[] = dbResult({ data: hostedResult.data || [], error: hostedResult.error });
    // A very big gathering has more requests than come with it at once: load the whole list.
    for (const e of hosted) if ((e.requests || []).length >= DB_ROWS) {
      e.requests = await allRows((from, to) => db.from("requests").select("*, guest:users!user_id(name,avatar_url,bio)").eq("event_id", e.id).order("id").range(from, to));
    }
    // How many gatherings each guest asking to join has attended, for the host deciding.
    const guestIds = [...new Set(hosted.flatMap((e) => (e.requests || []).map((r: any) => r.user_id)))];
    const attended = new Map<string, number>();
    for (let i = 0; i < guestIds.length; i += DB_ROWS) {
      for (const a of dbResult(await db.rpc("mehfil_attended", { p_user_ids: guestIds.slice(i, i + DB_ROWS) })) as any[] || []) attended.set(a.user_id, a.attended);
    }
    const approvedIds = new Set(own.filter((r) => r.status === "approved").map((r) => r.event_id));
    // The other person in each of the user's parties: who invited them, or the friend coming along.
    const partners = await partnerNames(own);
    const events = new Map<string, Event>();
    for (const r of own) if (r.event) events.set(r.event.id, visibleEvent(r.event, user.id, approvedIds.has(r.event.id)));
    for (const e of hosted) events.set(e.id, visibleEvent(e, user.id));
    const result: State = {
      notifications,
      following: (dbResult({ data: followResult.data || [], error: followResult.error }) as any[]).map((f) => f.host_id),
      blocked: (dbResult({ data: blockResult.data || [], error: blockResult.error }) as any[]).map((b) => ({ id: b.blocked_id, name: b.person?.name || "Someone" })),
      events: [...events.values()],
      requests: [
        ...own.map((r) => ({ ...visibleRequest(r), partnerName: partners.get(r.id) })),
        ...hosted.flatMap((e) => (e.requests || []).map((r: any) => ({
          ...hostRequest(r), guestName: r.guest?.name || "Guest",
          guestAvatar: r.guest?.avatar_url || undefined, guestBio: r.guest?.bio || undefined, guestAttended: attended.get(r.user_id) ?? 0,
          // For door check-in without signal, on the day before and the day of the gathering.
          passHashes: r.status === "approved" && (e.date === indiaDate() || e.date === indiaDate(1)) ? passHashes(r) : undefined,
        }))),
      ],
    };
    return ok(result);
  } catch (error) { return fail(error); }
}

/** GET /events/cities — cities with upcoming gatherings, for the Discover city picker. */
export async function listCities() {
  try { return okPublic(await feedCities()); } catch (error) { return fail(error); }
}

/** GET /events?category=&when=today|week&q=&city=&cursor=&limit= — one page of the public feed. */
export async function listEvents(req: NextRequest) {
  try {
    const params = req.nextUrl.searchParams;
    return okPublic(await publicFeed({
      category: params.get("category"), when: params.get("when"), q: params.get("q"),
      city: params.get("city"), cursor: params.get("cursor"), limit: Number(params.get("limit")) || undefined,
    }));
  } catch (error) { return fail(error); }
}

export async function eventDetail(req: NextRequest, id: string) {
  try {
    const user = await optionalUser(req);
    const db = adminDb();
    const eventResult = await db.from("events").select("*").eq("id", id).maybeSingle();
    const row = dbResult(eventResult);
    if (!row || row.status !== "published") throw new ApiFailure("Event not found", 404);
    let approved = false;
    if (user) {
      const reqResult = await db.from("requests").select("status")
        .eq("event_id", id).eq("user_id", user.id).maybeSingle();
      approved = dbResult(reqResult)?.status === "approved";
    }
    const [withFacts] = await withListingFacts([visibleEvent(row, user?.id, approved)]);
    return ok(withFacts);
  } catch (error) { return fail(error); }
}

/** A listing from the create or edit form, checked the same way for both. */
function listingFromBody(body: any, id: string, hostId: string): Event {
  const event: Event = {
    ...body, id, host: hostId,
    questions: Array.isArray(body.questions) ? body.questions.map((q: unknown) => String(q).trim()).filter(Boolean) : [],
    meetingPoint: typeof body.meetingPoint === "string" && body.meetingPoint.trim() ? body.meetingPoint.trim() : undefined,
    photo: typeof body.photo === "string" && body.photo ? body.photo : undefined,
    priceInr: Number(body.priceInr) > 0 ? Number(body.priceInr) : 0,
    // Only a well-formed pin is stored; anything else is dropped rather than saved.
    venuePoint: body.venuePoint && typeof body.venuePoint === "object"
      ? { latitude: Number(body.venuePoint.latitude), longitude: Number(body.venuePoint.longitude) }
      : undefined,
  };
  try { validateEvent(event, { photoPrefix: coverPhotoPrefix() }); } catch (error) { throw new ApiFailure((error as Error).message, 400); }
  if (!event.city || !findCity(event.city)) throw new ApiFailure("Choose a supported city", 400);
  if (event.date < indiaDate() || (event.date === indiaDate() && event.time <= indiaTime())) {
    throw new ApiFailure("Choose an upcoming event time", 400);
  }
  return event;
}

/** Online and deposit payments need the host's Razorpay account connected. */
async function requireOnlinePayments(hostId: string, event: Event, checkHost = hostCanTakePayments) {
  if (!event.priceInr || !["online", "deposit"].includes(event.paymentMode || "")) return;
  if (!(await checkHost(hostId))) throw new ApiFailure("Connect Razorpay in Host studio to take payments online, or choose pay at the venue", 400);
}

export async function createEvent(req: NextRequest, deps: OpsDeps = {}) {
  try {
    const user = await (deps.currentUser ?? currentUser)(req);
    const profile = await (deps.ensureProfile ?? ensureProfile)(user);
    requireHostProfile(profile);
    const body = await readJsonObject(req);
    const draftId = typeof body.draftId === "string" ? body.draftId : "";
    delete body.draftId;
    const event = listingFromBody(body, crypto.randomUUID(), user.id);
    await requireOnlinePayments(user.id, event, deps.hostCanTakePayments);
    const db = (deps.db ?? adminDb)();
    await (deps.takeAction ?? takeAction)(user.id, "publish", db);
    // The column predates the end of ID checks: it now means "has published a gathering". It puts Host on their
    // profile and lets people follow them, and mehfil_edit_event needs it, so it is set before the gathering exists.
    if (!profile.host_verified) dbResult(await db.from("users").update({ host_verified: true, updated_at: new Date().toISOString() }).eq("id", user.id));
    const { data, error } = await db.from("events")
      .insert(domainEventToDbInsert(event)).select("*").single();
    const created = dbResult({ data, error });
    (deps.sendQueuedSoon ?? sendQueuedSoon)();
    // Publishing from a draft removes the draft; a failure here should not undo the published event.
    if (draftId) await db.from("event_drafts").delete().eq("id", draftId).eq("host_id", user.id);
    return ok(visibleEvent(created, user.id), 201);
  } catch (error) { return fail(error); }
}

/**
 * PATCH /events/:id — the host edits a published gathering. The database applies the limits once
 * guests have joined and tells guests about a new date, time or place.
 */
export async function editEvent(req: NextRequest, id: string, deps: OpsDeps = {}) {
  try {
    const user = await (deps.currentUser ?? currentUser)(req);
    const event = listingFromBody(await readJsonObject(req), id, user.id);
    await requireOnlinePayments(user.id, event, deps.hostCanTakePayments);
    const { id: _id, host_id: _host, ...patch } = domainEventToDbInsert(event);
    const callRpc = deps.rpc ?? rpc;
    const result = await callRpc("mehfil_edit_event", { p_event_id: id, p_host_id: user.id, p_patch: patch });
    (deps.sendQueuedSoon ?? sendQueuedSoon)();
    const db = (deps.db ?? adminDb)();
    const row = dbResult(await db.from("events").select("*").eq("id", id).single());
    return ok({ event: visibleEvent(row, user.id), changed: result.changed as string[], told: result.told as number });
  } catch (error) { return fail(error); }
}

export async function reserve(req: NextRequest, id: string) {
  try {
    const user = await currentUser(req);
    const profile = await ensureProfile(user);
    if (profile.name === "New member" || profile.email.endsWith("@placeholder.invalid")) {
      throw new ApiFailure("Complete your profile before requesting a place", 403);
    }
    const body = await req.json();
    const note = requireText(body.note || "No introduction added.", "note", 1000);
    const eventResult = await adminDb().from("events").select("*").eq("id", id).maybeSingle();
    const event = dbResult(eventResult);
    if (!event) throw new ApiFailure("Event not found", 404);
    if (event.profile_required && !profile.name.trim()) throw new ApiFailure("Complete your profile", 403);
    const requiredAge = Math.max(event.min_age || 0, event.adults_only ? 18 : 0);
    if (requiredAge) {
      if (!profile.dob) throw new ApiFailure("Add your date of birth before requesting a place", 403);
      if (ageOn(profile.dob, event.date) < requiredAge) throw new ApiFailure("Age requirement is not met", 403);
    }
    const questions: string[] = Array.isArray(event.questions) ? event.questions : [];
    const answers: string[] = Array.isArray(body.answers) ? body.answers.map((a: unknown) => String(a ?? "").trim()) : [];
    if (answers.length !== questions.length || answers.some((a) => !a || a.length > 500)) {
      throw new ApiFailure("Answer each of the host's questions (up to 500 characters each)", 400);
    }
    if ((event.students_only || event.women_only) && body.confirmEligibility !== true) {
      throw new ApiFailure("Confirm that you meet who this gathering is for", 400);
    }
    // Either person having blocked the other closes the gathering to this guest, without saying why.
    if (await blockedBetween(user.id, event.host_id)) throw new ApiFailure("This gathering isn't available to you", 403);
    let row = await rpc("mehfil_reserve", { p_event_id: id, p_user_id: user.id, p_note: note, p_seats: body.bringFriend === true ? 2 : 1 });
    if (questions.length) {
      row = dbResult(await adminDb().from("requests").update({ answers }).eq("id", row.id).select("*").single());
    }
    sendQueuedSoon();
    return ok({ request: visibleRequest(row), status: row.status }, row.status === "waitlisted" ? 202 : 200);
  } catch (error) { return fail(error); }
}

export async function cancel(req: NextRequest, id: string) {
  try {
    const user = await currentUser(req);
    const row = await rpc("mehfil_cancel", { p_event_id: id, p_user_id: user.id });
    sendQueuedSoon();
    paymentWorkSoon();
    return ok({ cancelled: true, request: visibleRequest(row) });
  } catch (error) { return fail(error); }
}

export async function decide(req: NextRequest, id: string) {
  try {
    const user = await currentUser(req);
    const body = await req.json();
    if (!["approved", "declined", "removed"].includes(body?.status)) {
      throw new ApiFailure("Invalid decision", 400);
    }
    const row = await rpc("mehfil_decide", {
      p_request_id: id, p_host_id: user.id, p_action: body.status,
    });
    sendQueuedSoon();
    paymentWorkSoon();
    return ok(hostRequest(row));
  } catch (error) { return fail(error); }
}

export async function checkIn(req: NextRequest, deps: OpsDeps = {}) {
  try {
    const user = await (deps.currentUser ?? currentUser)(req);
    const body = await readJsonObject(req);
    const eventId = requireText(body.eventId, "eventId", 100);
    const callRpc = deps.rpc ?? rpc;
    // A guest picked from the door list (or queued offline), or a pass from QR/entry code.
    // mehfil_check_in_request verifies event ownership, status and window before reading requests.
    const row = body.requestId !== undefined
      ? await callRpc("mehfil_check_in_request", {
        p_event_id: eventId, p_host_id: user.id, p_request_id: requireText(body.requestId, "requestId", 100),
      })
      : await callRpc("mehfil_check_in", {
        p_event_id: eventId, p_host_id: user.id, p_pass: requireText(body.qrToken, "qrToken", 100),
      });
    return ok({ checkedIn: true, guestId: row.user_id, checkedInAt: row.checked_in_at });
  } catch (error) { return fail(error); }
}


export async function quota(id: string) {
  try {
    const db = adminDb();
    const eventResult = await db.from("events").select("capacity").eq("id", id).maybeSingle();
    const event = dbResult(eventResult);
    if (!event) throw new ApiFailure("Event not found", 404);
    // Places taken count seats: a guest bringing a friend takes two.
    const taken = dbResult(await db.rpc("mehfil_taken", { p_event_id: id }));
    const totalTaken = Number(taken) || 0;
    return ok({ totalCapacity: event.capacity - 1, totalTaken,
      availableSpots: Math.max(0, event.capacity - 1 - totalTaken) });
  } catch (error) { return fail(error); }
}

export async function myProfile(req: NextRequest) {
  try {
    const user = await currentUser(req);
    const profile = publicProfile(await ensureProfile(user));
    if (!profile.isHost) return ok(profile);
    const followers = await adminDb().from("follows").select("follower_id", { count: "exact", head: true }).eq("host_id", user.id);
    return ok({ ...profile, followerCount: followers.count || 0 });
  } catch (error) { return fail(error); }
}

export async function updateProfile(req: NextRequest, deps: OpsDeps = {}) {
  try {
    const user = await (deps.currentUser ?? currentUser)(req);
    const current = await (deps.ensureProfile ?? ensureProfile)(user);
    const db = (deps.db ?? adminDb)();
    const canEmail = (deps.emailEnabled ?? emailEnabled)();
    const body = await readJsonObject(req);
    const updates: Record<string, unknown> = {};
    let pendingEmail: string | null = null;
    if (body.name !== undefined) updates.name = requireText(body.name, "name", 80);
    if (body.email !== undefined) {
      const email = requireText(body.email, "email", 160).toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiFailure("Invalid email", 400);
      if (email !== current.email.trim().toLowerCase()) {
        pendingEmail = email;
        // A new address must be confirmed before it gets email, and earlier bounces no longer apply.
        Object.assign(updates, { email, email_verified_at: null, email_suppressed_at: null, email_verification_sent_at: null });
      }
    }
    if (body.dob !== undefined) {
      const dob = requireText(body.dob, "dob", 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || !Number.isFinite(Date.parse(`${dob}T00:00:00Z`)) ||
        new Date(`${dob}T00:00:00Z`).toISOString().slice(0, 10) !== dob || dob > indiaDate()) {
        throw new ApiFailure("Invalid date of birth", 400);
      }
      updates.dob = dob;
    }
    if (body.bio !== undefined) {
      const bio = requireText(body.bio, "about me", 160, true).replace(/\s+/g, " ");
      updates.bio = bio || null;
    }
    if (body.interests !== undefined) {
      if (!Array.isArray(body.interests) || body.interests.length > 5 || body.interests.some((i: unknown) => typeof i !== "string" || !categoryMembers(i))) {
        throw new ApiFailure("Choose up to 5 interests from the categories", 400);
      }
      updates.interests = [...new Set(body.interests as string[])];
    }
    if (body.socials !== undefined) {
      if (!body.socials || typeof body.socials !== "object") throw new ApiFailure("Invalid socials", 400);
      for (const { key, label } of SOCIAL_NETWORKS) {
        const given = body.socials[key];
        if (given === undefined) continue;
        const handle = typeof given === "string" && given.length <= 300 ? parseSocial(key, given) : null;
        if (handle === null) throw new ApiFailure(`That doesn't look like ${/^[AEIOU]/.test(label) ? "an" : "a"} ${label} username or profile link`, 400);
        updates[`social_${key}`] = handle || null;
      }
    }
    if (body.emailPrefs !== undefined) {
      const given = body.emailPrefs;
      const keys: Array<keyof EmailPrefs> = ["updates", "reminders", "hostAlerts", "followedHosts"];
      if (!given || typeof given !== "object" || Object.entries(given).some(([k, v]) => !keys.includes(k as keyof EmailPrefs) || typeof v !== "boolean")) {
        throw new ApiFailure("Invalid email settings", 400);
      }
      updates.email_prefs = { ...prefsOf(current), ...given };
    }
    if (!Object.keys(updates).length && body.email === undefined) throw new ApiFailure("No supported profile fields", 400);
    if (pendingEmail) {
      await (deps.takeAction ?? takeAction)(user.id, "emailChange", db);
      if (canEmail) {
        await (deps.takeKeyedAction ?? takeKeyedAction)(
          "email_recipient",
          pendingEmail,
          5,
          3_600,
          "Too many confirmation emails have been sent to this address recently. Try again later.",
          db,
        );
      }
    }
    const saved = Object.keys(updates).length
      ? dbResult(await db.from("users").update(updates).eq("id", user.id).select("*").single())
      : current;
    // Send the confirmation link for a new address once the response has gone out.
    if ("email" in updates && canEmail) {
      const sendVerify = deps.sendVerificationEmail ?? sendVerificationEmail;
      if (deps.sendVerificationEmail) {
        try { await sendVerify(saved); } catch (error) { console.error("[notifications] confirmation email not sent", error); }
      } else {
        after(async () => {
          try { await sendVerify(saved); } catch (error) { console.error("[notifications] confirmation email not sent", error); }
        });
      }
    }
    return ok(publicProfile(saved));
  } catch (error) { return fail(error); }
}

/** The signed-in user and the event, if the user is its host or a confirmed guest. One database call. */
export async function roomMember(req: NextRequest, eventId: string) {
  const user = await currentUser(req);
  const event = await rpc("mehfil_room_access", { p_event_id: eventId, p_user_id: user.id });
  if (!event) throw new ApiFailure("Event not found", 404);
  if (event.status !== "published") throw new ApiFailure("This gathering is closed", 403);
  if (!event.member) throw new ApiFailure("Forbidden", 403);
  return { user, event: event as { id: string; host_id: string; date: string; status: string } };
}



export async function listReviews(req: NextRequest, id: string) {
  try {
    const { user } = await roomMember(req, id);
    const rows = await allRows((from, to) => adminDb().from("reviews").select("*").eq("event_id", id).order("id").range(from, to));
    const visible = rows.filter((row) => row.from_user_id === user.id ||
      (row.to_user_id === user.id && rows.some((other) =>
        other.from_user_id === row.to_user_id && other.to_user_id === row.from_user_id)));
    return ok(visible.map(dbReviewToDomain));
  } catch (error) { return fail(error); }
}

export async function addReview(req: NextRequest, id: string) {
  try {
    const { user, event } = await roomMember(req, id);
    if (event.date >= indiaDate()) throw new ApiFailure("Feedback opens after the gathering day", 403);
    const body = await req.json();
    const to = requireText(body.to, "review target", 100);
    const rating = Number(body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5 || to === user.id) {
      throw new ApiFailure("Invalid review", 400);
    }
    if (!Array.isArray(body.tags) || body.tags.length > 4 || body.tags.some((t: unknown) => typeof t !== "string" || t.length > 50)) {
      throw new ApiFailure("Invalid tags", 400);
    }
    const db = adminDb();
    const guests = await db.from("requests").select("user_id,checked_in,status")
      .eq("event_id", id).eq("status", "approved").eq("checked_in", true);
    const attendees = (dbResult({ data: guests.data || [], error: guests.error }) as any[]).map((r) => r.user_id);
    if (user.id === event.host_id ? !attendees.includes(to) : to !== event.host_id || !attendees.includes(user.id)) {
      throw new ApiFailure("Reviews require a checked-in guest and the event host", 403);
    }
    const existing = await db.from("reviews").select("id")
      .eq("event_id", id).eq("from_user_id", user.id).eq("to_user_id", to).maybeSingle();
    if (dbResult(existing)) throw new ApiFailure("Review already submitted", 409);
    const { data, error } = await db.from("reviews").insert({
      event_id: id, from_user_id: user.id, to_user_id: to, rating, tags: body.tags,
    }).select("*").single();
    return ok(dbReviewToDomain(dbResult({ data, error })), 201);
  } catch (error) { return fail(error); }
}

export async function submitReport(req: NextRequest, id: string, deps: OpsDeps = {}) {
  try {
    const user = await (deps.currentUser ?? currentUser)(req);
    if (!/^[\w-]{1,100}$/.test(id)) throw new ApiFailure("Event not found", 404);
    const body = await readJsonObject(req);
    const report = readReport(body, "gathering");
    const text = reportText(report);
    const db = (deps.db ?? adminDb)();
    await (deps.takeAction ?? takeAction)(user.id, "report", db);
    const event = dbResult(await db.from("events").select("id,status").eq("id", id).maybeSingle());
    if (!event || !["published", "cancelled"].includes(event.status)) throw new ApiFailure("Event not found", 404);
    const { data, error } = await db.from("reports")
      .insert({ event_id: id, user_id: user.id, reason: text })
      .select("id,status,created_at").single();
    if (error?.code === "23503") throw new ApiFailure("Event not found", 404);
    const saved = dbResult({ data, error });
    (deps.alertTeam ?? alertTeamSoon)({ id: saved.id, label: report.label, text, reporterId: user.id, eventId: id });
    return ok(saved, 201);
  } catch (error) { return fail(error); }
}

export async function cancelEvent(req: NextRequest, id: string) {
  try {
    const user = await currentUser(req);
    const row = await rpc("mehfil_cancel_event", { p_event_id: id, p_host_id: user.id });
    sendQueuedSoon();
    paymentWorkSoon();
    return ok({ event: visibleEvent(row, user.id), cancelled: true });
  } catch (error) { return fail(error); }
}

export async function health() {
  try {
    const { error } = await adminDb().from("events").select("id", { head: true }).limit(1);
    dbResult({ data: null, error });
    return ok({ status: "online", database: "online" });
  } catch (error) { return fail(error); }
}

export function unavailable(feature: string) {
  return fail(new ApiFailure(`${feature} is not available in production yet`, 501));
}


/** GET /friend-invites/:token — what a +1 invite link is for, before the friend signs in. */
export async function friendInvite(token: string) {
  try {
    if (!/^[0-9a-f]{40}$/.test(token)) throw new ApiFailure("This invite link isn't valid", 404);
    const row = dbResult(await adminDb().from("requests").select("event_id,status,seats,inviter:users!user_id(name),event:events(title,status)")
      .eq("friend_token", token).maybeSingle());
    if (!row || row.seats !== 2 || !["pending", "approved", "waitlisted"].includes(row.status) || row.event?.status !== "published") {
      throw new ApiFailure("This invite has already been used or is no longer valid", 404);
    }
    return ok({ eventId: row.event_id, eventTitle: row.event.title, inviterName: (row.inviter?.name || "Your friend").split(" ")[0], status: row.status });
  } catch (error) { return fail(error); }
}

/** POST /friend-invites/:token/claim — the friend accepts with their own account. */
export async function claimFriendInvite(req: NextRequest, token: string, deps: OpsDeps = {}) {
  try {
    const user = await (deps.currentUser ?? currentUser)(req);
    const profile = await (deps.ensureProfile ?? ensureProfile)(user);
    if (profile.name === "New member" || profile.email.endsWith("@placeholder.invalid")) {
      throw new ApiFailure("Complete your profile before accepting", 403);
    }
    if (!/^[0-9a-f]{40}$/.test(token)) throw new ApiFailure("This invite link isn't valid", 404);
    const body = await readJsonObject(req, true);
    const db = (deps.db ?? adminDb)();
    const invite = dbResult(await db.from("requests")
      .select("user_id,status,seats,event:events(id,host_id,date,min_age,adults_only,students_only,women_only)")
      .eq("friend_token", token).maybeSingle());
    if (!invite?.event || invite.seats !== 2 || !["pending", "approved", "waitlisted"].includes(invite.status)) {
      throw new ApiFailure("This invite has already been used or is no longer valid", 404);
    }
    const event = invite.event;
    if ((event.students_only || event.women_only) && body.confirmEligibility !== true) {
      throw new ApiFailure("Confirm that you meet who this gathering is for", 400);
    }
    const requiredAge = Math.max(event.min_age || 0, event.adults_only ? 18 : 0);
    if (requiredAge) {
      if (!profile.dob) throw new ApiFailure("Add your date of birth before accepting", 403);
      if (ageOn(profile.dob, event.date) < requiredAge) throw new ApiFailure("Age requirement is not met", 403);
    }
    const isBlocked = deps.blockedBetween ?? blockedBetween;
    if (await isBlocked(user.id, event.host_id) || await isBlocked(user.id, invite.user_id)) {
      throw new ApiFailure("This gathering isn't available to you", 403);
    }
    const row = await (deps.rpc ?? rpc)("mehfil_claim_friend", { p_token: token, p_user_id: user.id });
    (deps.sendQueuedSoon ?? sendQueuedSoon)();
    return ok({ request: visibleRequest(row), eventId: event.id });
  } catch (error) { return fail(error); }
}

/** POST /events/:id/friend/remove — the guest drops a +1 nobody has accepted yet. */
export async function dropFriend(req: NextRequest, id: string) {
  try {
    const user = await currentUser(req);
    const row = await rpc("mehfil_drop_friend", { p_event_id: id, p_user_id: user.id });
    sendQueuedSoon();
    return ok({ request: visibleRequest(row) });
  } catch (error) { return fail(error); }
}

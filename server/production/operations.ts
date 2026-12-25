import { after, type NextRequest } from "next/server";
import { createHash } from "node:crypto";
import { dbEventToDomain, dbRequestToDomain, dbReviewToDomain } from "@/server/db/mappers";
import { validateEvent } from "@/lib/event-validation";
import { findCity } from "@/lib/cities";
import type { Event, Request, State } from "@/types/domain";
import { adminDb, ApiFailure, dbResult, requireText } from "./config";
import { currentUser, ensureProfile, optionalUser, publicProfile } from "./auth";
import { fail, ok, okPublic } from "./http";
import { coverPhotoPrefix } from "./hosting";
import { sendQueuedSoon, sendVerificationEmail, userNotifications } from "./notifications";
import { emailEnabled } from "./email";
import { prefsOf, type EmailPrefs } from "@/lib/notification-copy";
import { feedCities, HIDDEN_ADDRESS, indiaDate, indiaTime, publicFeed, withListingFacts } from "./feed";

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
  return {
    ...req,
    token: req.status === "approved" ? req.token : "",
    ticketCode: req.status === "approved" ? row.ticket_code || undefined : undefined,
    checkedIn: row.checked_in,
  };
}

/** One-way fingerprints of a guest's QR token and entry code. The host's phone matches a scanned
 *  pass against these offline without ever receiving the pass itself. */
function passHashes(row: any) {
  return [row.token, row.ticket_code].filter(Boolean).map((pass: string) => createHash("sha256").update(pass).digest("hex"));
}

function hostRequest(row: any): Request {
  return { ...visibleRequest(row), token: "", ticketCode: undefined };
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
    const empty: State = { events: [], requests: [], notifications: [] };
    if (!user) return okPublic(empty);
    const db = adminDb();
    const [ownResult, hostedResult, notifications] = await Promise.all([
      db.from("requests").select("*, event:events(*)").eq("user_id", user.id)
        .order("created_at", { ascending: false }).limit(200),
      db.from("events").select("*, requests(*, guest:users!user_id(name))").eq("host_id", user.id)
        .order("date", { ascending: false }).limit(100),
      userNotifications(user.id),
    ]);
    const own: any[] = dbResult({ data: ownResult.data || [], error: ownResult.error });
    const hosted: any[] = dbResult({ data: hostedResult.data || [], error: hostedResult.error });
    const approvedIds = new Set(own.filter((r) => r.status === "approved").map((r) => r.event_id));
    const events = new Map<string, Event>();
    for (const r of own) if (r.event) events.set(r.event.id, visibleEvent(r.event, user.id, approvedIds.has(r.event.id)));
    for (const e of hosted) events.set(e.id, visibleEvent(e, user.id));
    const result: State = {
      notifications,
      events: [...events.values()],
      requests: [
        ...own.map(visibleRequest),
        ...hosted.flatMap((e) => (e.requests || []).map((r: any) => ({
          ...hostRequest(r), guestName: r.guest?.name || "Guest",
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

export async function createEvent(req: NextRequest) {
  try {
    const user = await currentUser(req);
    const profile = await ensureProfile(user);
    if (!profile.host_verified) throw new ApiFailure("Host verification required", 403);
    const body = await req.json();
    const draftId = typeof body.draftId === "string" ? body.draftId : "";
    delete body.draftId;
    const event: Event = {
      ...body, id: crypto.randomUUID(), host: user.id,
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
    const { domainEventToDbInsert } = await import("@/server/db/mappers");
    const { data, error } = await adminDb().from("events")
      .insert(domainEventToDbInsert(event)).select("*").single();
    const created = dbResult({ data, error });
    // Publishing from a draft removes the draft; a failure here should not undo the published event.
    if (draftId) await adminDb().from("event_drafts").delete().eq("id", draftId).eq("host_id", user.id);
    return ok(visibleEvent(created, user.id), 201);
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
    let row = await rpc("mehfil_reserve", { p_event_id: id, p_user_id: user.id, p_note: note });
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
    return ok(hostRequest(row));
  } catch (error) { return fail(error); }
}

export async function checkIn(req: NextRequest) {
  try {
    const user = await currentUser(req);
    const body = await req.json();
    const eventId = requireText(body.eventId, "eventId", 100);
    // A pass from the QR or entry code, or a guest picked from the door list (or queued offline).
    // mehfil_check_in still checks that the caller hosts this gathering and that the pass is valid.
    let pass: string;
    if (body.requestId !== undefined) {
      const found = dbResult(await adminDb().from("requests").select("token").eq("id", requireText(body.requestId, "requestId", 100))
        .eq("event_id", eventId).maybeSingle());
      if (!found) throw new ApiFailure("Invalid pass", 400);
      pass = found.token;
    } else {
      pass = requireText(body.qrToken, "qrToken", 100);
    }
    const row = await rpc("mehfil_check_in", {
      p_event_id: eventId, p_host_id: user.id, p_pass: pass,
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
    const countResult = await db.from("requests").select("id", { count: "exact", head: true })
      .eq("event_id", id).eq("status", "approved");
    if (countResult.error) dbResult({ data: null, error: countResult.error });
    const totalTaken = countResult.count || 0;
    return ok({ totalCapacity: event.capacity - 1, totalTaken,
      availableSpots: Math.max(0, event.capacity - 1 - totalTaken) });
  } catch (error) { return fail(error); }
}

export async function myProfile(req: NextRequest) {
  try {
    const user = await currentUser(req);
    return ok(publicProfile(await ensureProfile(user)));
  } catch (error) { return fail(error); }
}

export async function updateProfile(req: NextRequest) {
  try {
    const user = await currentUser(req);
    const current = await ensureProfile(user);
    const body = await req.json();
    const updates: Record<string, unknown> = {};
    if (body.name !== undefined) updates.name = requireText(body.name, "name", 80);
    if (body.email !== undefined) {
      const email = requireText(body.email, "email", 160);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiFailure("Invalid email", 400);
      if (email.toLowerCase() !== current.email.toLowerCase()) {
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
    if (body.emailPrefs !== undefined) {
      const given = body.emailPrefs;
      const keys: Array<keyof EmailPrefs> = ["updates", "reminders", "hostAlerts"];
      if (!given || typeof given !== "object" || Object.entries(given).some(([k, v]) => !keys.includes(k as keyof EmailPrefs) || typeof v !== "boolean")) {
        throw new ApiFailure("Invalid email settings", 400);
      }
      updates.email_prefs = { ...prefsOf(current), ...given };
    }
    if (!Object.keys(updates).length && body.email === undefined) throw new ApiFailure("No supported profile fields", 400);
    const saved = Object.keys(updates).length
      ? dbResult(await adminDb().from("users").update(updates).eq("id", user.id).select("*").single())
      : current;
    // Send the confirmation link for a new address once the response has gone out.
    if ("email" in updates && emailEnabled()) {
      after(async () => {
        try { await sendVerificationEmail(saved); } catch (error) { console.error("[notifications] confirmation email not sent", error); }
      });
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
    const { data, error } = await adminDb().from("reviews").select("*").eq("event_id", id).limit(200);
    const rows: any[] = dbResult({ data: data || [], error });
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

export async function submitReport(req: NextRequest, id: string) {
  try {
    const user = await currentUser(req);
    const body = await req.json();
    const reason = requireText(body.reason, "reason", 2000);
    const { data, error } = await adminDb().from("reports")
      .insert({ event_id: id, user_id: user.id, reason })
      .select("id,status,created_at").single();
    return ok(dbResult({ data, error }), 201);
  } catch (error) { return fail(error); }
}

export async function cancelEvent(req: NextRequest, id: string) {
  try {
    const user = await currentUser(req);
    const row = await rpc("mehfil_cancel_event", { p_event_id: id, p_host_id: user.id });
    sendQueuedSoon();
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

import type { NextRequest } from "next/server";
import { dbEventToDomain, dbRequestToDomain, dbMessageToDomain, dbReviewToDomain } from "@/server/db/mappers";
import { validateEvent } from "@/lib/event-validation";
import { findCity } from "@/lib/cities";
import type { Event, Request, State } from "@/types/domain";
import { adminDb, ApiFailure, dbResult, requireText } from "./config";
import { currentUser, ensureProfile, optionalUser, publicProfile } from "./auth";
import { fail, ok } from "./http";

const hiddenAddress = "Exact address is shared with approved guests on the gathering day";

function indiaDate() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function indiaTime() {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(new Date());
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
    address: showVenue ? event.address : hiddenAddress,
    publicPoint: showVenue ? event.publicPoint : undefined,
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

function hostRequest(row: any): Request {
  return { ...visibleRequest(row), token: "", ticketCode: undefined };
}

async function rpc(name: string, args: Record<string, unknown>) {
  const result = await (adminDb() as any).rpc(name, args);
  return dbResult(result) as any;
}

export async function state(req: NextRequest) {
  try {
    const db = adminDb();
    const user = await optionalUser(req);
    if (user) await ensureProfile(user);
    const { data: eventRows, error: eventError } = await db.from("events")
      .select("*").eq("status", "published").gte("date", indiaDate())
      .or("price_inr.is.null,price_inr.eq.0").order("date", { ascending: true }).limit(100);
    const publicRows: any[] = dbResult({ data: eventRows || [], error: eventError });
    let requestRows: any[] = [];
    let rows: any[] = publicRows;
    if (user) {
      const own = await db.from("requests").select("*").eq("user_id", user.id).limit(500);
      const ownRows: any[] = dbResult({ data: own.data || [], error: own.error });
      const hostedEventsResult = await db.from("events").select("*").eq("host_id", user.id).limit(100);
      const hostedEvents: any[] = dbResult({ data: hostedEventsResult.data || [], error: hostedEventsResult.error });
      const ownEventIds = ownRows.map((r) => r.event_id);
      const ownEventsResult = ownEventIds.length
        ? await db.from("events").select("*").in("id", ownEventIds).limit(100)
        : { data: [], error: null };
      rows = [...new Map([
        ...publicRows,
        ...hostedEvents,
        ...dbResult({ data: ownEventsResult.data || [], error: ownEventsResult.error }),
      ].map((e: any) => [e.id, e])).values()];
      const hostedIds = hostedEvents.map((e) => e.id);
      const hosted = hostedIds.length
        ? await db.from("requests").select("*").in("event_id", hostedIds).limit(500)
        : { data: [], error: null };
      requestRows = [...new Map([
        ...ownRows,
        ...dbResult({ data: hosted.data || [], error: hosted.error }),
      ].map((r) => [r.id, r])).values()];
    }
    const approvedIds = new Set(requestRows
      .filter((r) => r.user_id === user?.id && r.status === "approved")
      .map((r) => r.event_id));
    const roomIds = rows.filter((e) => e.host_id === user?.id || approvedIds.has(e.id)).map((e) => e.id);
    const messages = roomIds.length
      ? await db.from("messages").select("*").in("event_id", roomIds)
        .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(500)
      : { data: [], error: null };
    const hostedIds = new Set(rows.filter((e) => e.host_id === user?.id).map((e) => e.id));
    const messageRows: any[] = dbResult({ data: messages.data || [], error: messages.error });
    const visibleUserIds = [...new Set([
      ...requestRows.filter((r) => hostedIds.has(r.event_id)).map((r) => r.user_id),
      ...messageRows.map((m) => m.user_id),
    ])];
    const guestUsers = visibleUserIds.length
      ? await db.from("users").select("id,name").in("id", visibleUserIds).limit(500)
      : { data: [], error: null };
    const names = new Map((dbResult({ data: guestUsers.data || [], error: guestUsers.error }) as any[])
      .map((p) => [p.id, p.name]));
    const result: State = {
      events: rows.map((e) => visibleEvent(e, user?.id, approvedIds.has(e.id))),
      requests: requestRows.map((r) => {
        const own = r.user_id === user?.id;
        return own ? visibleRequest(r) : {
          ...hostRequest(r),
          guestName: names.get(r.user_id) || "Guest",
        };
      }),
      messages: messageRows.reverse().map((m) => ({ ...dbMessageToDomain(m), senderName: names.get(m.user_id) || "Guest" })),
      reviews: [],
      reports: [],
    };
    return ok(result);
  } catch (error) { return fail(error); }
}

export async function listEvents(req: NextRequest) {
  try {
    const db = adminDb();
    const url = req.nextUrl;
    const city = url.searchParams.get("city");
    const category = url.searchParams.get("category");
    const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || 30), 1), 50);
    let query = db.from("events").select("*").eq("status", "published")
      .gte("date", indiaDate()).or("price_inr.is.null,price_inr.eq.0")
      .order("date", { ascending: true }).limit(limit);
    if (city) query = query.eq("city", requireText(city, "city", 80));
    if (category && category !== "All gatherings") query = query.eq("category", requireText(category, "category", 50));
    const { data, error } = await query;
    return ok((dbResult({ data: data || [], error }) as any[]).map((row) => visibleEvent(row)));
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
    return ok(visibleEvent(row, user?.id, approved));
  } catch (error) { return fail(error); }
}

export async function createEvent(req: NextRequest) {
  try {
    const user = await currentUser(req);
    const profile = await ensureProfile(user);
    if (!profile.host_verified) throw new ApiFailure("Host verification required", 403);
    const body = await req.json();
    const event: Event = { ...body, id: crypto.randomUUID(), host: user.id };
    try { validateEvent(event); } catch (error) { throw new ApiFailure((error as Error).message, 400); }
    if (!event.city || !findCity(event.city)) throw new ApiFailure("Choose a supported city", 400);
    if (event.date < indiaDate() || (event.date === indiaDate() && event.time <= indiaTime())) {
      throw new ApiFailure("Choose an upcoming event time", 400);
    }
    if (event.priceInr) throw new ApiFailure("Paid events are not available yet", 400);
    if (event.photo) throw new ApiFailure("Photo uploads are not available yet", 400);
    if (event.conditions?.studentsOnly || event.conditions?.womenOnly) {
      throw new ApiFailure("Restricted eligibility is not available yet", 400);
    }
    const { domainEventToDbInsert } = await import("@/server/db/mappers");
    const { data, error } = await adminDb().from("events")
      .insert(domainEventToDbInsert(event)).select("*").single();
    return ok(visibleEvent(dbResult({ data, error }), user.id), 201);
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
    const row = await rpc("mehfil_reserve", { p_event_id: id, p_user_id: user.id, p_note: note });
    return ok({ request: visibleRequest(row), status: row.status }, row.status === "waitlisted" ? 202 : 200);
  } catch (error) { return fail(error); }
}

export async function cancel(req: NextRequest, id: string) {
  try {
    const user = await currentUser(req);
    const row = await rpc("mehfil_cancel", { p_event_id: id, p_user_id: user.id });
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
    return ok(hostRequest(row));
  } catch (error) { return fail(error); }
}

export async function checkIn(req: NextRequest) {
  try {
    const user = await currentUser(req);
    const body = await req.json();
    const eventId = requireText(body.eventId, "eventId", 100);
    const pass = requireText(body.qrToken, "qrToken", 100);
    const row = await rpc("mehfil_check_in", {
      p_event_id: eventId, p_host_id: user.id, p_pass: pass,
    });
    return ok({ checkedIn: true, guestId: row.user_id, checkedInAt: row.checked_in_at });
  } catch (error) { return fail(error); }
}

export async function roster(req: NextRequest, id: string) {
  try {
    const user = await currentUser(req);
    const db = adminDb();
    const eventResult = await db.from("events").select("id,title,capacity,join_mode,host_id")
      .eq("id", id).maybeSingle();
    const event = dbResult(eventResult);
    if (!event) throw new ApiFailure("Event not found", 404);
    if (event.host_id !== user.id) throw new ApiFailure("Forbidden", 403);
    const requestResult = await db.from("requests").select("*").eq("event_id", id)
      .order("created_at", { ascending: true }).limit(500);
    const requests: any[] = dbResult({ data: requestResult.data || [], error: requestResult.error });
    const count = (status: string) => requests.filter((r) => r.status === status).length;
    return ok({
      event: { id: event.id, title: event.title, capacity: event.capacity, joinMode: event.join_mode },
      counts: { confirmed: count("approved"), pendingReview: count("pending"), waitlisted: count("waitlisted") },
      attendees: requests.filter((r) => r.status === "approved").map(hostRequest),
      pending: requests.filter((r) => r.status === "pending").map(hostRequest),
      waitlist: requests.filter((r) => r.status === "waitlisted").map(hostRequest),
    });
  } catch (error) { return fail(error); }
}

export async function quota(req: NextRequest, id: string) {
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
      availableSpots: Math.max(0, event.capacity - 1 - totalTaken), ratioMode: "unrestricted" });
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
    await ensureProfile(user);
    const body = await req.json();
    const updates: { name?: string; email?: string; dob?: string | null } = {};
    if (body.name !== undefined) updates.name = requireText(body.name, "name", 80);
    if (body.email !== undefined) {
      const email = requireText(body.email, "email", 160);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiFailure("Invalid email", 400);
      updates.email = email;
    }
    if (body.dob !== undefined) {
      const dob = requireText(body.dob, "dob", 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || !Number.isFinite(Date.parse(`${dob}T00:00:00Z`)) ||
        new Date(`${dob}T00:00:00Z`).toISOString().slice(0, 10) !== dob || dob > indiaDate()) {
        throw new ApiFailure("Invalid date of birth", 400);
      }
      updates.dob = dob;
    }
    if (!Object.keys(updates).length) throw new ApiFailure("No supported profile fields", 400);
    const { data, error } = await adminDb().from("users").update(updates)
      .eq("id", user.id).select("*").single();
    return ok(publicProfile(dbResult({ data, error })));
  } catch (error) { return fail(error); }
}

export async function hostApplication(req: NextRequest) {
  try {
    const user = await currentUser(req);
    const profile = await ensureProfile(user);
    if (profile.host_verified) throw new ApiFailure("You are already an approved host", 409);
    if (profile.name === "New member" || profile.email.endsWith("@placeholder.invalid") || !profile.dob) {
      throw new ApiFailure("Complete your profile before applying to host", 403);
    }
    if (ageOn(profile.dob, indiaDate()) < 18) throw new ApiFailure("Hosts must be at least 18", 403);
    const body = await req.json();
    const note = requireText(body.note, "application note", 1000);
    const db = adminDb();
    const previous = await db.from("host_applications").select("status")
      .eq("user_id", user.id).maybeSingle();
    const existing = dbResult(previous);
    if (existing?.status === "pending") return ok({ status: "pending" });
    const { data, error } = await db.from("host_applications")
      .upsert({ user_id: user.id, note, status: "pending", updated_at: new Date().toISOString() })
      .select("status,created_at").single();
    return ok(dbResult({ data, error }), 201);
  } catch (error) { return fail(error); }
}

export async function myHostApplication(req: NextRequest) {
  try {
    const user = await currentUser(req);
    const { data, error } = await adminDb().from("host_applications")
      .select("status,created_at,updated_at").eq("user_id", user.id).maybeSingle();
    return ok(dbResult({ data, error }));
  } catch (error) { return fail(error); }
}

async function roomMember(req: NextRequest, eventId: string) {
  const user = await currentUser(req);
  const db = adminDb();
  const eventResult = await db.from("events").select("id,host_id,date,status").eq("id", eventId).maybeSingle();
  const event = dbResult(eventResult);
  if (!event) throw new ApiFailure("Event not found", 404);
  if (event.status !== "published") throw new ApiFailure("This gathering is closed", 403);
  if (event.host_id === user.id) return { user, event };
  const memberResult = await db.from("requests").select("status")
    .eq("event_id", eventId).eq("user_id", user.id).maybeSingle();
  if (dbResult(memberResult)?.status !== "approved") throw new ApiFailure("Forbidden", 403);
  return { user, event };
}

export async function listMessages(req: NextRequest, id: string) {
  try {
    await roomMember(req, id);
    const before = req.nextUrl.searchParams.get("before");
    let query = adminDb().from("messages").select("*").eq("event_id", id)
      .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(51);
    if (before) {
      const [time, messageId, extra] = before.split("|");
      if (extra || !/^\d{4}-\d{2}-\d{2}T[\d:.]+(?:Z|[+-]\d{2}:\d{2})$/.test(time) ||
        !/^[0-9a-f-]{36}$/i.test(messageId)) throw new ApiFailure("Invalid message cursor", 400);
      query = query.or(`created_at.lt.${time},and(created_at.eq.${time},id.lt.${messageId})`);
    }
    const { data, error } = await query;
    const rows: any[] = dbResult({ data: data || [], error });
    const page = rows.slice(0, 50);
    const nextCursor = rows.length > 50 && page.length
      ? `${page[page.length - 1].created_at}|${page[page.length - 1].id}` : null;
    const userIds = [...new Set(page.map((row) => row.user_id))];
    const usersResult = userIds.length
      ? await adminDb().from("users").select("id,name").in("id", userIds)
      : { data: [], error: null };
    const names = new Map((dbResult({ data: usersResult.data || [], error: usersResult.error }) as any[])
      .map((row) => [row.id, row.name]));
    return ok({ items: page.reverse().map((row) => ({
      ...dbMessageToDomain(row), senderName: names.get(row.user_id) || "Guest",
    })), nextCursor });
  } catch (error) { return fail(error); }
}

export async function addMessage(req: NextRequest, id: string) {
  try {
    const { user } = await roomMember(req, id);
    const body = await req.json();
    const message = requireText(body.text, "message", 1000);
    const { data, error } = await adminDb().from("messages")
      .insert({ event_id: id, user_id: user.id, text: message })
      .select("*").single();
    return ok(dbMessageToDomain(dbResult({ data, error })), 201);
  } catch (error) { return fail(error); }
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

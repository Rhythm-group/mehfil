import { dbEventToDomain } from "@/server/db/mappers";
import { categoryMembers } from "@/lib/live-categories";
import type { Event, FeedPage, HostInfo } from "@/types/domain";
import { adminDb, ApiFailure, dbResult } from "./config";

const FEED_PAGE = 24;
export const HIDDEN_ADDRESS = "Exact address is shared with approved guests on the gathering day";

type FeedQuery = { category?: string | null; when?: string | null; q?: string | null; city?: string | null; cursor?: string | null; limit?: number };

export function indiaDate(offsetDays = 0) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date(Date.now() + offsetDays * 86400000));
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function indiaTime() {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(new Date());
}

/** A public listing: the venue is never included. */
export function publicEvent(row: any): Event {
  return { ...dbEventToDomain(row), address: HIDDEN_ADDRESS, venuePoint: undefined };
}

/** Letters, digits, spaces, apostrophes and hyphens only, so the text is safe inside a PostgREST filter. */
export function searchTerm(q: string | null | undefined) {
  return (q || "").normalize("NFKC").replace(/[^\p{L}\p{N}\s'-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60);
}

const CURSOR = /^(\d{4}-\d{2}-\d{2})\|(\d{2}:\d{2})\|([\w-]{1,64})$/;

/**
 * Upcoming published gatherings in date order, filtered on the server and paged by a
 * (date, time, id) cursor, so a visitor downloads one page at a time.
 */
export async function publicFeed(query: FeedQuery = {}): Promise<FeedPage> {
  const limit = Math.min(Math.max(Math.trunc(query.limit || FEED_PAGE), 1), 50);
  // Check the input before any database work, so a bad request is a 400, not a 503.
  const cursor = query.cursor ? CURSOR.exec(query.cursor) : null;
  if (query.cursor && !cursor) throw new ApiFailure("Invalid page cursor", 400);
  const members = query.category && query.category !== "All gatherings" ? categoryMembers(query.category) : undefined;
  if (members === null) throw new ApiFailure("Invalid category", 400);
  const today = indiaDate();
  let request = adminDb().from("events").select("*").eq("status", "published").gte("date", today)
    .order("date", { ascending: true }).order("time", { ascending: true }).order("id", { ascending: true })
    .limit(limit + 1);

  const groups: string[] = [];
  if (cursor) {
    const [, d, t, id] = cursor;
    groups.push(`date.gt."${d}",and(date.eq."${d}",time.gt."${t}"),and(date.eq."${d}",time.eq."${t}",id.gt."${id}")`);
  } else {
    // Leave out gatherings that have already started today.
    groups.push(`date.gt."${today}",time.gt."${indiaTime()}"`);
  }
  const term = searchTerm(query.q);
  if (term) groups.push(["title", "description", "area", "city"].map((column) => `${column}.ilike."*${term}*"`).join(","));
  // Several OR groups must all hold: PostgREST nests them as or=(and(or(…),or(…))).
  request = request.or(groups.length === 1 ? groups[0] : `and(${groups.map((g) => `or(${g})`).join(",")})`);

  if (query.when === "today") request = request.eq("date", today);
  else if (query.when === "week") request = request.lte("date", indiaDate(7));
  if (members) request = request.in("category", members);
  if (query.city) request = request.eq("city", query.city.slice(0, 80));

  const { data, error } = await request;
  const rows: any[] = dbResult({ data: data || [], error });
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  return {
    items: await withListingFacts(page.map(publicEvent)),
    nextCursor: rows.length > limit && last ? `${last.date}|${String(last.time).slice(0, 5)}|${last.id}` : null,
  };
}

/** "Aman Vaibhav" → "Aman V." Listings show hosts by first name and last initial. */
export function publicName(full: string | null | undefined) {
  const parts = (full || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length || full === "New member") return "Mehfil host";
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.` : parts[0];
}

let factsWarned = false;

/**
 * Adds the host's public facts and the places left to listings, in one database call.
 * Listings still load without them if the call fails (for example before migration 9 is applied).
 */
export async function withListingFacts(events: Event[]): Promise<Event[]> {
  if (!events.length) return events;
  const { data, error } = await adminDb().rpc("mehfil_listing_facts", { p_event_ids: events.map((e) => e.id) });
  if (error) {
    if (!factsWarned) { factsWarned = true; console.error(`[production-db] listing facts unavailable: ${error.message}`); }
    return events;
  }
  const facts = new Map((data as any[] || []).map((row) => [row.event_id, row]));
  return events.map((event) => {
    const row = facts.get(event.id);
    if (!row) return event;
    const hostInfo: HostInfo = {
      name: publicName(row.host_name), avatar: row.host_avatar || undefined, verified: Boolean(row.host_verified), hosted: row.hosted ?? 0,
      rating: row.rating == null ? undefined : Number(row.rating), ratingCount: row.rating_count ?? 0,
    };
    return { ...event, hostInfo, spotsLeft: Math.max(0, event.capacity - 1 - (row.taken ?? 0)) };
  });
}

/** Cities with upcoming gatherings, busiest first. */
export async function feedCities(): Promise<Array<{ city: string; gatherings: number }>> {
  return dbResult(await adminDb().rpc("mehfil_feed_cities")) || [];
}

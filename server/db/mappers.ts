/**
 * Database <-> Domain Type Mappers
 *
 * Provides bidirectional translation between Supabase PostgreSQL snake_case rows
 * and Mehfil application domain camelCase models.
 */

import type { Event, Request, Message, Review } from "@/types/domain";
import type { Tables, InsertTables } from "@/types/supabase";

type DbEvent = Tables<"events">;
type DbRequest = Tables<"requests">;
type DbMessage = Tables<"messages">;
type DbReview = Tables<"reviews">;

// ==========================================
// EVENT MAPPERS
// ==========================================
export function dbEventToDomain(row: DbEvent): Event {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    area: row.area,
    city: row.city,
    venuePoint:
      row.latitude && row.longitude
        ? { latitude: row.latitude, longitude: row.longitude }
        : undefined,
    photo: row.photo_url ?? undefined,
    date: row.date,
    time: row.time,
    end: row.end_time,
    capacity: row.capacity,
    host: row.host_id,
    description: row.description,
    rules: row.rules || "Alcohol-free. Respect neighbours and each other.",
    address: row.address,
    color: row.color,
    symbol: row.symbol,
    adultsOnly: row.adults_only || undefined,
    conditions: {
      minAge: (row.min_age as 0 | 18 | 21) ?? undefined,
      studentsOnly: row.students_only || undefined,
      womenOnly: row.women_only || undefined,
      profileRequired: row.profile_required || undefined,
      friendsWelcome: row.friends_welcome || undefined,
      note: row.join_note ?? undefined,
    },
    joinMode: (row.join_mode as "open" | "approval") ?? "approval",
    priceInr: row.price_inr ?? undefined,
    paymentMode: row.payment_mode ?? undefined,
    includes: row.includes ?? undefined,
    status: row.status ?? "published",
    meetingPoint: row.meeting_point ?? undefined,
    questions: Array.isArray(row.questions) ? row.questions : [],
    messagesDeletedAt: row.messages_deleted_at || undefined,
  };
}

export function domainEventToDbInsert(event: Event): InsertTables<"events"> {
  return {
    id: event.id,
    title: event.title,
    category: event.category,
    area: event.area,
    city: event.city || "Pune",
    latitude: event.venuePoint?.latitude ?? null,
    longitude: event.venuePoint?.longitude ?? null,
    photo_url: event.photo ?? null,
    date: event.date,
    time: event.time,
    end_time: event.end,
    capacity: event.capacity,
    host_id: event.host,
    description: event.description,
    rules: event.rules || null,
    address: event.address,
    color: event.color || "orange",
    symbol: event.symbol || "dice",
    adults_only: Boolean(event.adultsOnly),
    min_age: event.conditions?.minAge ?? null,
    students_only: Boolean(event.conditions?.studentsOnly),
    women_only: Boolean(event.conditions?.womenOnly),
    profile_required: Boolean(event.conditions?.profileRequired),
    friends_welcome: Boolean(event.conditions?.friendsWelcome),
    join_note: event.conditions?.note ?? null,
    join_mode: event.joinMode || "approval",
    price_inr: event.priceInr ?? null,
    payment_mode: event.priceInr ? event.paymentMode || "venue" : null,
    includes: event.includes ?? null,
    meeting_point: event.meetingPoint ?? null,
    questions: event.questions ?? [],
  };
}

// ==========================================
// REQUEST MAPPERS
// ==========================================
export function dbRequestToDomain(row: DbRequest): Request {
  return {
    id: row.id,
    eventId: row.event_id,
    user: row.user_id,
    note: row.note,
    status: row.status,
    token: row.token,
    checkedIn: row.checked_in,
    answers: Array.isArray(row.answers) ? row.answers : [],
    seats: row.seats ?? 1,
    companionOf: row.companion_of || undefined,
  };
}

// ==========================================
// MESSAGE MAPPERS
// ==========================================
export function dbMessageToDomain(row: DbMessage): Message {
  return {
    id: row.id,
    eventId: row.event_id,
    user: row.user_id,
    // Never send the text of a removed message.
    text: row.deleted_at ? "" : row.text,
    createdAt: row.created_at,
    updatedAt: row.updated_at ?? row.created_at,
    pinnedAt: row.deleted_at ? undefined : row.pinned_at ?? undefined,
    deleted: row.deleted_at ? true : undefined,
    removedByHost: row.deleted_at && row.deleted_by && row.deleted_by !== row.user_id ? true : undefined,
  };
}

// ==========================================
// REVIEW MAPPERS
// ==========================================
export function dbReviewToDomain(row: DbReview): Review {
  return {
    eventId: row.event_id,
    from: row.from_user_id,
    to: row.to_user_id,
    rating: row.rating,
    tags: Array.isArray(row.tags) ? (row.tags as string[]) : [],
  };
}


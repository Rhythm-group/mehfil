import type { Event } from "@/types/domain";
import { LEGACY_CATEGORIES, LIVE_CATEGORIES } from "./live-categories";

/** Hosts choose the group size and there is no limit on it. This only catches slips like an extra few zeros. */
export const MOST_PEOPLE = 100_000;

export type ValidationOptions = {
  /** Public URL prefix of the cover-photo bucket. Photos from anywhere else are rejected. */
  photoPrefix?: string;
};

/** Shape and limit checks for an event submitted by a host. Throws an Error with a user-facing message. */
export function validateEvent(e: Event, options: ValidationOptions = {}) {
  if (
    e.priceInr !== undefined &&
    (!Number.isInteger(e.priceInr) || e.priceInr < 0 || e.priceInr > 100000)
  )
    throw Error("Enter a whole-rupee price from 0 to 100000.");
  if (
    e.includes !== undefined &&
    (typeof e.includes !== "string" || e.includes.length > 300)
  )
    throw Error("Keep what's included within 300 characters.");
  if (
    e.photo !== undefined &&
    (typeof e.photo !== "string" ||
      !options.photoPrefix ||
      !e.photo.startsWith(options.photoPrefix) ||
      e.photo.length > 500 ||
      !/^[A-Za-z0-9\-._~:/%]+$/.test(e.photo))
  )
    throw Error("Choose a valid cover photo.");
  if (e.adultsOnly !== undefined && typeof e.adultsOnly !== "boolean")
    throw Error("Invalid age restriction.");
  if (
    e.venuePoint &&
    (!Number.isFinite(e.venuePoint.latitude) ||
      !Number.isFinite(e.venuePoint.longitude) ||
      Math.abs(e.venuePoint.latitude) > 90 ||
      Math.abs(e.venuePoint.longitude) > 180)
  )
    throw Error("Choose a valid map pin.");
  if (e.paymentMode !== undefined && !["venue", "online", "deposit"].includes(e.paymentMode))
    throw Error("Choose how guests pay.");
  if (e.joinMode !== undefined && !["open", "approval"].includes(e.joinMode))
    throw Error("Invalid joining mode.");
  if (
    e.meetingPoint !== undefined &&
    (typeof e.meetingPoint !== "string" || e.meetingPoint.length > 120)
  )
    throw Error("Keep the meeting point within 120 characters.");
  if (
    e.questions !== undefined &&
    (!Array.isArray(e.questions) ||
      e.questions.length > 3 ||
      e.questions.some((q) => typeof q !== "string" || q.trim().length < 3 || q.length > 200))
  )
    throw Error("Add up to three questions, each 3 to 200 characters.");
  if (e.conditions) {
    const c = e.conditions;
    if (
      ![undefined, 0, 18, 21].includes(c.minAge) ||
      [c.studentsOnly, c.womenOnly, c.profileRequired, c.friendsWelcome].some(
        (v) => v !== undefined && typeof v !== "boolean",
      ) ||
      (c.note !== undefined &&
        (typeof c.note !== "string" || c.note.length > 500))
    )
      throw Error("Invalid joining conditions.");
  }
  const strings = [
    e.id,
    e.title,
    e.category,
    e.area,
    e.date,
    e.time,
    e.end,
    e.host,
    e.description,
    e.rules,
    e.address,
    e.symbol,
    e.color,
  ];
  if (
    e.city !== undefined &&
    (typeof e.city !== "string" || !e.city.trim() || e.city.length > 80)
  )
    throw Error("Enter a city, up to 80 characters.");
  if (strings.some((v) => typeof v !== "string" || !v.trim()))
    throw Error("Complete every event field.");
  if (
    e.title.length > 90 ||
    e.area.length > 60 ||
    e.description.length > 1200 ||
    e.rules.length > 1000 ||
    e.address.length > 200
  )
    throw Error("An event field is too long.");
  if (
    ![...LIVE_CATEGORIES, ...LEGACY_CATEGORIES].includes(e.category as never)
  )
    throw Error("Choose a supported category.");
  if (!Number.isInteger(e.capacity) || e.capacity < 2 || e.capacity > MOST_PEOPLE)
    throw Error("Capacity must be a whole number, 2 or more.");
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(e.date) ||
    !Number.isFinite(Date.parse(e.date + "T00:00:00Z")) ||
    new Date(e.date + "T00:00:00Z").toISOString().slice(0, 10) !== e.date
  )
    throw Error("Choose a valid date.");
  if (
    ![e.time, e.end].every((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)) ||
    e.end <= e.time
  )
    throw Error("End time must be after start time on the same day.");
}

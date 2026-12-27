import type { Event, Request, Review } from "@/types/domain";

/** What each number of stars means, so a rating says the same thing whoever gives it. */
export const RATING_WORDS = ["", "Bad", "Not great", "Okay", "Good", "Loved it"] as const;

/** Optional words to go with the stars. The server accepts four at most, of up to 50 characters each. */
const TAGS = {
  host: { good: ["Welcoming", "Well organised", "Good mix of people", "Just as described"], bad: ["Started late", "Poorly organised", "Not as described", "Felt left out"] },
  guest: { good: ["On time", "Easy to talk to", "Joined in", "Helped out"], bad: ["Came late", "Left early", "Didn't join in", "Ignored the house rules"] },
};
export const ratingTags = (about: "host" | "guest", rating: number): string[] => TAGS[about][rating >= 4 ? "good" : "bad"];

export type RatedPerson = { id: string; name: string; avatar?: string; mine?: Review; theirs?: Review };

/** The people this user can rate after a gathering, with what each has said so far. */
export function peopleToRate(event: Event, userId: string, requests: Request[], reviews: Review[]): RatedPerson[] {
  const people = event.host === userId
    ? requests.filter((r) => r.eventId === event.id && r.status === "approved" && r.checkedIn).map((r) => ({ id: r.user, name: r.guestName || "Guest", avatar: r.guestAvatar }))
    : [{ id: event.host, name: event.hostInfo?.name || "Your host", avatar: event.hostInfo?.avatar }];
  return people.map((person) => ({
    ...person,
    mine: reviews.find((r) => r.from === userId && r.to === person.id),
    theirs: reviews.find((r) => r.from === person.id && r.to === userId),
  }));
}

export type Closed = "cancelled" | "not-in" | "too-early" | "not-checked-in" | "nobody-came";

/** Why there is nothing to rate, or null when there is. Mirrors the checks in addReview on the server. */
export function feedbackClosed(event: Event, userId: string, requests: Request[], today: string): Closed | null {
  const isHost = event.host === userId;
  const mine = requests.find((r) => r.eventId === event.id && r.user === userId);
  if (!isHost && mine?.status !== "approved") return "not-in";
  if (event.status === "cancelled") return "cancelled";
  if (event.date >= today) return "too-early";
  if (!isHost) return mine?.checkedIn ? null : "not-checked-in";
  return requests.some((r) => r.eventId === event.id && r.status === "approved" && r.checkedIn) ? null : "nobody-came";
}

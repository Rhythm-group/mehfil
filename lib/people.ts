import type { Person } from "@/types/domain";

const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;

/** Someone's track record in one line, and the smaller facts under it. */
export function hostingFacts(person: Pick<Person, "host" | "hosted" | "rating" | "ratingCount" | "followers" | "attended" | "upcoming">) {
  const attended = `Been to ${count(person.attended, "gathering")}`;
  if (!person.host) return { headline: person.attended ? `${attended}.` : "No gatherings yet.", details: [] as string[] };
  const headline = person.hosted
    ? `Hosted ${count(person.hosted, "gathering")}.${person.rating !== undefined ? ` Rated ${person.rating.toFixed(1)} out of 5.` : ""}`
    : person.upcoming.length ? "New host. First gathering coming up." : "New host.";
  return { headline, details: [
    ...(person.rating !== undefined ? [count(person.ratingCount, "rating")] : []),
    count(person.followers, "follower"),
    ...(person.attended ? [attended] : []),
  ] };
}

import type { CardEvent } from "@/components/ui/GatheringCard";

export type Example = CardEvent & { id: string; headline?: string };

// Made-up gatherings that show what people host. The page always labels them as examples.
// `weekday` is 0 for Sunday; dates are worked out from today so they never look stale.
const EXAMPLES: Array<Omit<Example, "date"> & { weekday: number }> = [
  { id: "carrom", headline: "Carrom on a terrace. One seat left.", title: "Carrom on the terrace", category: "Games", photo: "/images/landing/carrom.webp", weekday: 0, time: "18:30", area: "Salt Lake", city: "Kolkata", spotsLeft: 1 },
  { id: "cricket", headline: "Gully cricket at seven. Three short.", title: "Gully cricket, all levels", category: "Sports", photo: "/images/landing/cricket.webp", weekday: 0, time: "07:00", area: "Kothrud", city: "Pune", spotsLeft: 3 },
  { id: "clay", headline: "Clay on your hands. Two wheels free.", title: "First go at the potter's wheel", category: "Creative", photo: "/images/landing/clay.webp", weekday: 6, time: "11:00", area: "Bandra", city: "Mumbai", priceInr: 450, spotsLeft: 2 },
  { id: "tabla", headline: "Bring an instrument. Or just your ears.", title: "Tabla and whatever you play", category: "Music", photo: "/images/landing/tabla.webp", weekday: 5, time: "19:00", area: "Mylapore", city: "Chennai", priceInr: 150, spotsLeft: 3 },
  { id: "sketch", headline: "Sketch badly in a park. Two spots.", title: "Picnic and sketching", category: "Outdoors", photo: "/images/landing/sketch.webp", weekday: 0, time: "16:30", area: "Lodhi Colony", city: "Delhi", spotsLeft: 2 },
  { id: "badminton", title: "Badminton under the lights", category: "Sports", photo: "/images/landing/badminton.webp", weekday: 5, time: "20:30", area: "Assi", city: "Varanasi", priceInr: 50, spotsLeft: 1 },
  { id: "tiffin", title: "Office-tiffin swap", category: "Food", photo: "/images/landing/tiffin.webp", weekday: 6, time: "13:00", area: "Nashik Road", city: "Nashik", spotsLeft: 6 },
  { id: "books", title: "Bring the book you never finished", category: "Books", photo: "/images/landing/books.webp", weekday: 6, time: "17:30", area: "Fergusson Road", city: "Pune", spotsLeft: 4 },
];

/** The examples on their next dates after `today` (YYYY-MM-DD). */
export function landingExamples(today: string): Example[] {
  const start = new Date(`${today}T00:00:00Z`);
  return EXAMPLES.map(({ weekday, ...example }) => {
    const date = new Date(start);
    date.setUTCDate(start.getUTCDate() + ((weekday - start.getUTCDay() + 6) % 7) + 1);
    return { ...example, date: date.toISOString().slice(0, 10) };
  });
}

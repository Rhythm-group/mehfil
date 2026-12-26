import Landing from "@/components/landing/Landing";
import { landingExamples } from "@/lib/landing-examples";
import { indiaDate, publicFeed } from "@/server/production/feed";
import type { Event } from "@/types/domain";
import "./design.css";
import "./landing.css";

export const metadata = { title: "Mehfil: small gatherings near you" };

// Rendered ahead and refreshed at most every five minutes, so visitors never wait for the database.
export const revalidate = 300;

async function upcoming(): Promise<Event[]> {
  try {
    return (await publicFeed({ limit: 6 })).items;
  } catch {
    // No database at build time, or it is briefly unavailable: the page shows examples.
    return [];
  }
}

export default async function Home() {
  return <Landing gatherings={await upcoming()} examples={landingExamples(indiaDate())} />;
}

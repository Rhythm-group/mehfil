import Landing from "@/components/landing/Landing";
import { landingExamples } from "@/lib/landing-examples";
import { indiaDate, publicFeed } from "@/server/production/feed";
import type { FeedPage } from "@/types/domain";
import "./landing.css";

export const metadata = { title: "Mehfil: small gatherings near you" };

// The first page of gatherings is rendered into the HTML and refreshed at most every 30 seconds,
// so visitors see listings without waiting and the database sees one read per 30 seconds.
export const revalidate = 30;

async function firstPage(): Promise<FeedPage | null> {
  try {
    return await publicFeed();
  } catch {
    // No database at build time, or it is briefly unavailable: the browser loads the feed instead.
    return null;
  }
}

export default async function Home() {
  return <Landing initialFeed={await firstPage()} examples={landingExamples(indiaDate())} />;
}

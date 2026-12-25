import LiveApp from "@/components/live/LiveApp";
import { publicFeed } from "@/server/production/feed";
import type { FeedPage } from "@/types/domain";

export const metadata = { title: "Events | Mehfil" };

// The first page of gatherings is rendered into the HTML and regenerated at most every 30 seconds,
// so visitors see listings without waiting for JavaScript and the database sees one read per
// 30 seconds instead of one per visit.
export const revalidate = 30;

async function firstPage(): Promise<FeedPage | null> {
  try {
    return await publicFeed();
  } catch {
    // No database at build time, or it is briefly unavailable: the page loads the feed in the browser.
    return null;
  }
}

export default async function EventsPage() {
  return <LiveApp initialView="discover" initialFeed={await firstPage()} />;
}

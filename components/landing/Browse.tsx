"use client";

import FeedBrowser from "@/components/live/FeedBrowser";
import { useFeed } from "@/components/live/useFeed";
import GatheringCard from "@/components/ui/GatheringCard";
import type { Example } from "@/lib/landing-examples";
import type { FeedPage } from "@/types/domain";

/** Every upcoming gathering, open to people without an account. */
export default function Browse({ initialFeed, examples }: { initialFeed: FeedPage | null; examples: Example[] }) {
  const feed = useFeed(initialFeed);
  return <FeedBrowser feed={feed} heading="h3" step={6} gatheringLink={(id) => ({ href: `/r/${encodeURIComponent(id)}/` })} hostLink={{ href: "/host/" }}
    whenEmpty={<div className="land-examples">
      <h3>What people host</h3>
      <p>These are examples, to give you ideas.</p>
      <div className="mf-grid">{examples.map((e) => <GatheringCard key={e.id} event={e} />)}</div>
    </div>} />;
}

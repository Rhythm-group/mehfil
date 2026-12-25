"use client";

import { dateLabel, timeLabel } from "@/lib/formatters";
import LiveArt from "@/components/live/LiveArt";
import { EmptyIcon, useLive } from "@/components/live/LiveContext";
import { LIVE_CATEGORIES } from "@/lib/live-categories";

export default function DiscoverView() {
  const { feed, feedHasMore, feedStatus, loadMoreFeed, retryFeed, linkTo, go, search, setSearch, category, setCategory, dateFilter, setDateFilter } = useLive();
  // Filtering and paging happen on the server; cancelled gatherings never reach the feed.
  const discover = feed.filter((item) => item.status !== "cancelled");
  const loading = feedStatus === "loading";
  const count = `${discover.length}${feedHasMore ? "+" : ""} upcoming ${discover.length === 1 && !feedHasMore ? "gathering" : "gatherings"}`;

  return <>
    <section className="page-heading live-discovery-heading"><div><h1>Find your next gathering.</h1><p>Meet people nearby through small gatherings.</p></div><a className="secondary" {...linkTo("host")}>Host a meetup →</a></section>
    <div className="live-filters">
      <label>Search gatherings <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Games, music, a city or neighbourhood…" /></label>
      <label>When <select value={dateFilter} onChange={(e) => setDateFilter(e.target.value)}><option value="any">Any upcoming day</option><option value="today">Today</option><option value="week">Next 7 days</option></select></label>
    </div>
    <div className="live-category-list" role="group" aria-label="Filter by category">
      {["All gatherings", ...LIVE_CATEGORIES].map((name) => <button key={name} type="button" aria-pressed={category === name} onClick={() => setCategory(name)}>{name}</button>)}
    </div>
    <p className="live-results" role="status">{loading ? "Finding gatherings…" : feedStatus === "error" && !discover.length ? "" : count}</p>
    {feedStatus === "error" && <div className="live-feed-error" role="alert"><p>Gatherings couldn&apos;t be loaded. Check your connection and try again.</p><button type="button" className="secondary" onClick={retryFeed}>Try again</button></div>}
    <div className="live-grid" aria-busy={loading || undefined} data-stale={loading || undefined}>
      {discover.map((item) => <a className="live-event-card" key={item.id} {...linkTo("event", item.id)}>
        <LiveArt event={item} thumbnail />
        <span className="eyebrow">{item.category} · {item.city}</span>
        <strong>{item.title}</strong>
        <span className="live-card-meta">{dateLabel(item.date)} · {timeLabel(item.time)} IST · {item.area}</span>
        <span className="live-card-price">{item.priceInr ? `₹${item.priceInr.toLocaleString("en-IN")}` : "Free"}</span>
        <span className="live-card-action" aria-hidden="true">See gathering →</span>
      </a>)}
    </div>
    {feedHasMore && !loading && <div className="live-feed-more">
      <button type="button" className="secondary" onClick={loadMoreFeed} disabled={feedStatus === "more"} aria-busy={feedStatus === "more" || undefined}>{feedStatus === "more" ? "Loading…" : "Show more gatherings"}</button>
    </div>}
    {!discover.length && feedStatus === "ready" && <div className="live-empty"><EmptyIcon /><h2>No gatherings match yet.</h2><p>Try another search, category, or day. You can also host the first one.</p><button className="secondary" onClick={() => { setSearch(""); setCategory("All gatherings"); setDateFilter("any"); }}>Clear filters</button><button className="primary" onClick={() => go("host", "")}>Host a meetup</button></div>}
  </>;
}

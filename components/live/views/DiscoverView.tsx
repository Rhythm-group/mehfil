"use client";

import TodayCard from "@/components/live/TodayCard";
import { dateLabel, timeLabel } from "@/lib/formatters";
import LiveArt from "@/components/live/LiveArt";
import { EmptyIcon, useLive } from "@/components/live/LiveContext";
import { LIVE_CATEGORIES } from "@/lib/live-categories";
import { HostByline, spotsText } from "@/components/live/HostInfo";

export default function DiscoverView() {
  const { state, feed, feedHasMore, feedStatus, loadMoreFeed, retryFeed, linkTo, go, search, setSearch, category, setCategory, dateFilter, setDateFilter, city, setCity, cities } = useLive();
  // Keep a remembered city selectable even when it has no gatherings right now.
  const cityOptions = city && !cities.some((c) => c.city === city) ? [{ city, gatherings: 0 }, ...cities] : cities;
  // Filtering and paging happen on the server; cancelled gatherings never reach the feed.
  // Gatherings by people you've blocked don't appear.
  const blocked = new Set(state.blocked.map((b) => b.id));
  const discover = feed.filter((item) => item.status !== "cancelled" && !blocked.has(item.host));
  const loading = feedStatus === "loading";
  const count = `${discover.length}${feedHasMore ? "+" : ""} upcoming ${discover.length === 1 && !feedHasMore ? "gathering" : "gatherings"}`;

  return <>
    <TodayCard role="guest" />
    <section className="page-heading live-discovery-heading"><div><h1>Find your next gathering.</h1><p>Meet people nearby through small gatherings.</p></div><a className="secondary" {...linkTo("host")}>Host a meetup →</a></section>
    <div className="live-filters">
      <label>Search gatherings <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Games, music, a city or neighbourhood…" /></label>
      <label>When <select value={dateFilter} onChange={(e) => setDateFilter(e.target.value)}><option value="any">Any upcoming day</option><option value="today">Today</option><option value="week">Next 7 days</option></select></label>
      <label>City <select value={city} onChange={(e) => setCity(e.target.value)}>
        <option value="">All cities</option>
        {cityOptions.map((c) => <option key={c.city} value={c.city}>{c.city}{c.gatherings ? ` (${c.gatherings})` : ""}</option>)}
      </select></label>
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
        {item.hostInfo && <HostByline host={item.hostInfo} />}
        <span className="live-card-meta">{dateLabel(item.date)} · {timeLabel(item.time)} IST · {item.area}</span>
        <span className="live-card-price">{item.priceInr ? `₹${item.priceInr.toLocaleString("en-IN")}` : "Free"}{item.spotsLeft !== undefined && <span className="live-card-spots" data-full={item.spotsLeft === 0 || undefined} data-few={(item.spotsLeft > 0 && item.spotsLeft <= 3) || undefined}> · {spotsText(item)}</span>}</span>
        <span className="live-card-action" aria-hidden="true">See gathering →</span>
      </a>)}
    </div>
    {feedHasMore && !loading && <div className="live-feed-more">
      <button type="button" className="secondary" onClick={loadMoreFeed} disabled={feedStatus === "more"} aria-busy={feedStatus === "more" || undefined}>{feedStatus === "more" ? "Loading…" : "Show more gatherings"}</button>
    </div>}
    {!discover.length && feedStatus === "ready" && <div className="live-empty"><EmptyIcon /><h2>No gatherings match yet.</h2><p>Try another search, category, or day. You can also host the first one.</p><button className="secondary" onClick={() => { setSearch(""); setCategory("All gatherings"); setDateFilter("any"); setCity(""); }}>{city ? "Show all cities" : "Clear filters"}</button><button className="primary" onClick={() => go("host", "")}>Host a meetup</button></div>}
  </>;
}

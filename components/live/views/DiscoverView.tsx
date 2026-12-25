"use client";

import { dateLabel, timeLabel } from "@/lib/formatters";
import LiveArt from "@/components/live/LiveArt";
import { EmptyIcon, useLive } from "@/components/live/LiveContext";
import { LIVE_CATEGORIES, browseCategory } from "@/lib/live-categories";
import { eventHasStarted } from "@/lib/live-flow";
import { priceText } from "@/components/live/listing";

export default function DiscoverView() {
  const { state, today, nowTime, linkTo, go, search, setSearch, category, setCategory, dateFilter, setDateFilter } = useLive();
  const weekEnd = new Date(Date.parse(`${today}T00:00:00Z`) + 7 * 86400000).toISOString().slice(0, 10);
  const discover = state.events.filter((item) => item.status !== "cancelled" &&
    !eventHasStarted(item.date, item.time, today, nowTime) &&
    (category === "All gatherings" || browseCategory(item.category) === category) &&
    (dateFilter === "any" || (dateFilter === "today" && item.date === today) || (dateFilter === "week" && item.date <= weekEnd)) &&
    (!search || `${item.title} ${item.description} ${item.area} ${item.city}`.toLowerCase().includes(search.toLowerCase())));

  return <>
    <section className="page-heading live-discovery-heading"><div><h1>Find your next gathering.</h1><p>Meet people nearby through small gatherings.</p></div><a className="secondary" {...linkTo("host")}>Host a meetup →</a></section>
    <div className="live-filters">
      <label>Search gatherings <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Games, music, a city or neighbourhood…" /></label>
      <label>When <select value={dateFilter} onChange={(e) => setDateFilter(e.target.value)}><option value="any">Any upcoming day</option><option value="today">Today</option><option value="week">Next 7 days</option></select></label>
    </div>
    <div className="live-category-list" role="group" aria-label="Filter by category">
      {["All gatherings", ...LIVE_CATEGORIES].map((name) => <button key={name} type="button" aria-pressed={category === name} onClick={() => setCategory(name)}>{name}</button>)}
    </div>
    <p className="live-results">{discover.length} upcoming {discover.length === 1 ? "gathering" : "gatherings"}</p>
    <div className="live-grid">
      {discover.map((item) => <a className="live-event-card" key={item.id} {...linkTo("event", item.id)}>
        <LiveArt event={item} />
        <span className="eyebrow">{item.category} · {item.city}</span>
        <strong>{item.title}</strong>
        <span className="live-card-meta">{dateLabel(item.date)} · {timeLabel(item.time)} IST · {item.area}</span>
        <span className="live-card-price">{item.priceInr ? `₹${item.priceInr.toLocaleString("en-IN")}` : "Free"}</span>
        <span className="live-card-action" aria-hidden="true">See gathering →</span>
      </a>)}
    </div>
    {!discover.length && <div className="live-empty"><EmptyIcon /><h2>No gatherings match yet.</h2><p>Try another search, category, or day. You can also host the first one.</p><button className="secondary" onClick={() => { setSearch(""); setCategory("All gatherings"); setDateFilter("any"); }}>Clear filters</button><button className="primary" onClick={() => go("host", "")}>Host a meetup</button></div>}
  </>;
}

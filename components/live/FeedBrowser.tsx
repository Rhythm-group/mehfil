"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "@/components/live/Art";
import GatheringCard from "@/components/ui/GatheringCard";
import { LIVE_CATEGORIES } from "@/lib/live-categories";
import { ALL_CATEGORIES, type FeedState } from "./useFeed";

type LinkProps = { href: string; onClick?: (e: React.MouseEvent) => void };
type Props = {
  feed: FeedState;
  gatheringLink: (id: string) => LinkProps;
  hostLink: LinkProps;
  /** People whose gatherings don't appear (blocked by the viewer). */
  hiddenHosts?: string[];
  heading?: "h2" | "h3";
  /** Show at least this many at first and per "Show more", e.g. on the landing page: two full rows on wide screens. Everything loaded by default. */
  step?: number;
  /** On wide screens, put the filters in a column beside the gatherings. */
  aside?: boolean;
  /** Shown under the message when there is nothing on anywhere. */
  whenEmpty?: React.ReactNode;
};

/** Search, city and category filters over a grid of gatherings. */
export default function FeedBrowser({ feed: f, gatheringLink, hostLink, hiddenHosts = [], heading = "h2", step: least = Infinity, aside, whenEmpty }: Props) {
  const Heading = heading;
  const grid = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(least);
  useEffect(() => {
    if (least === Infinity) return;
    const fit = () => { if (grid.current) setStep(Math.max(least, 2 * getComputedStyle(grid.current).gridTemplateColumns.split(" ").length)); };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [least]);
  const [visible, setVisible] = useState(step);
  useEffect(() => setVisible(step), [step, f.search, f.category, f.dateFilter, f.city]);

  // Keep a remembered city selectable even when it has no gatherings right now.
  const cityOptions = f.city && !f.cities.some((c) => c.city === f.city) ? [{ city: f.city, gatherings: 0 }, ...f.cities] : f.cities;
  const items = f.feed.filter((item) => item.status !== "cancelled" && !hiddenHosts.includes(item.host));
  const loading = f.feedStatus === "loading";
  const filtered = Boolean(f.search || f.city || f.category !== ALL_CATEGORIES || f.dateFilter !== "any");
  const count = `${items.length}${f.feedHasMore ? "+" : ""} upcoming ${items.length === 1 && !f.feedHasMore ? "gathering" : "gatherings"}`;
  const clear = () => { f.setSearch(""); f.setCategory(ALL_CATEGORIES); f.setDateFilter("any"); f.setCity(""); };
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  // Filters beside the list can be used from far down it: start the new results from the top.
  const pick = (change: () => void) => { change(); if (list.current && list.current.getBoundingClientRect().top < 0) list.current.scrollIntoView(); };
  const chip = (label: string, on: boolean, change: () => void, wideOnly?: boolean) =>
    <button key={label} type="button" className="mf-chip" data-wide={wideOnly || undefined} aria-pressed={on} onClick={() => pick(change)}>{label}</button>;
  const more = () => {
    if (visible + step > items.length) f.loadMoreFeed();
    setVisible((n) => n + step);
  };

  return <div className="disc" data-aside={aside || undefined}>
    <div className="disc-find">
      <label><span className="live-sr-only">Search gatherings</span><Icon name="search" /><input type="search" value={f.search} onChange={(e) => f.setSearch(e.target.value)} placeholder="Carrom, music, Kothrud" /></label>
      <label><span className="live-sr-only">City</span><Icon name="pin" /><select value={f.city} onChange={(e) => f.setCity(e.target.value)}>
        <option value="">All cities</option>
        {cityOptions.map((c) => <option key={c.city} value={c.city}>{c.city}{c.gatherings ? ` (${c.gatherings})` : ""}</option>)}
      </select></label>
    </div>

    <div className="disc-chips">
      <div role="group" aria-labelledby={`${id}-when`}>
        <p id={`${id}-when`}>When</p>
        {aside && chip("Any day", f.dateFilter === "any", () => f.setDateFilter("any"), true)}
        {[["today", "Today"], ["week", "Next 7 days"]].map(([value, label]) => chip(label, f.dateFilter === value, () => f.setDateFilter(f.dateFilter === value ? "any" : value)))}
      </div>
      <div role="group" aria-labelledby={`${id}-category`}>
        <p id={`${id}-category`}>Category</p>
        {[ALL_CATEGORIES, ...LIVE_CATEGORIES].map((name) => chip(name === ALL_CATEGORIES ? "Everything" : name, f.category === name, () => f.setCategory(name)))}
      </div>
    </div>

    <div className="disc-list" ref={list}>
    <p className="disc-count" role="status">{loading ? "Finding gatherings…" : items.length ? count : ""}</p>
    {f.feedStatus === "error" && <div className="disc-empty" role="alert"><p>Gatherings couldn&apos;t be loaded. Check your connection and try again.</p><button type="button" className="mf-btn mf-btn--quiet" onClick={f.retryFeed}>Try again</button></div>}

    <div className="mf-grid" ref={grid} aria-busy={loading || undefined} data-stale={loading || undefined}>
      {items.slice(0, visible).map((item) => <GatheringCard key={item.id} event={item} heading={heading} {...gatheringLink(item.id)} />)}
    </div>

    {(items.length > visible || f.feedHasMore) && !loading && <div className="disc-more">
      <button type="button" className="mf-btn mf-btn--quiet" onClick={more} disabled={f.feedStatus === "more"} aria-busy={f.feedStatus === "more" || undefined}>{f.feedStatus === "more" ? "Loading…" : "Show more gatherings"}</button>
    </div>}
    {!items.length && f.feedStatus === "ready" && <>
      <div className="disc-empty">
        {(filtered || !whenEmpty) && <img className="empty-photo" src="/images/landing/sketch.webp" alt="" />}
        <Heading>Nothing on. Yet.</Heading>
        <p>{filtered ? "Try another day or category, or host the first one yourself." : "Someone has to go first. Pick a day and host one yourself."}</p>
        <div className="disc-actions">
          {filtered && <button type="button" className="mf-btn" onClick={clear}>{f.city ? "Show all cities" : "Clear filters"}</button>}
          <a className={`mf-btn${filtered ? " mf-btn--quiet" : ""}`} {...hostLink}>Host a gathering</a>
        </div>
      </div>
      {!filtered && whenEmpty}
    </>}
    </div>
  </div>;
}

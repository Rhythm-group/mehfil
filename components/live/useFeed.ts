"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Event, FeedPage } from "@/types/domain";
import { livePublic } from "@/lib/api/live";

export const ALL_CATEGORIES = "All gatherings";
const DEFAULT_KEY = feedKey(ALL_CATEGORIES, "any", "", "");
const CITY_KEY = "mehfil-city";

function feedKey(category: string, when: string, q: string, city: string) {
  const params = new URLSearchParams();
  if (city) params.set("city", city);
  if (category !== ALL_CATEGORIES) params.set("category", category);
  if (when !== "any") params.set("when", when);
  if (q.trim()) params.set("q", q.trim().toLowerCase());
  return params.toString();
}

/**
 * The public feed and its filters, for the landing page (signed out) and Discover (signed in).
 * Filtering and paging happen on the server. Nothing is fetched while `active` is false.
 */
export function useFeed(initial: FeedPage | null, active = true) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState(ALL_CATEGORIES);
  const [dateFilter, setDateFilter] = useState("any");
  /** "" means every city. Remembered on this device. */
  const [city, setCityState] = useState("");
  const [cities, setCities] = useState<Array<{ city: string; gatherings: number }>>([]);
  const [feed, setFeed] = useState<Event[]>(initial?.items || []);
  const [cursor, setCursor] = useState<string | null>(initial?.nextCursor ?? null);
  const [feedStatus, setFeedStatus] = useState<"ready" | "loading" | "more" | "error">(initial ? "ready" : "loading");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const loadedKey = useRef<string | null>(initial ? DEFAULT_KEY : null);
  const request = useRef<AbortController | null>(null);

  const setCity = useCallback((value: string) => {
    setCityState(value);
    try { if (value) window.localStorage.setItem(CITY_KEY, value); else window.localStorage.removeItem(CITY_KEY); } catch { /* Not remembered. */ }
  }, []);
  // A city chosen on an earlier visit is remembered on this device.
  useEffect(() => {
    try { const saved = window.localStorage.getItem(CITY_KEY); if (saved) setCityState(saved); } catch { /* Storage blocked. */ }
  }, []);

  // Typing waits a moment before searching.
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const fetchFeed = useCallback((key: string, after: string | null) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setFeedStatus(after ? "more" : "loading");
    const params = new URLSearchParams(key);
    if (after) params.set("cursor", after);
    const query = params.toString();
    livePublic<FeedPage>(`/events${query ? `?${query}` : ""}`, controller.signal)
      .then((page) => {
        loadedKey.current = key;
        setFeed((current) => after ? [...current, ...page.items.filter((item) => !current.some((c) => c.id === item.id))] : page.items);
        setCursor(page.nextCursor);
        setFeedStatus("ready");
      })
      .catch(() => { if (!controller.signal.aborted) setFeedStatus("error"); });
  }, []);

  const citiesLoaded = useRef(false);
  useEffect(() => {
    if (!active || citiesLoaded.current) return;
    citiesLoaded.current = true;
    livePublic<Array<{ city: string; gatherings: number }>>("/events/cities").then(setCities).catch(() => { citiesLoaded.current = false; });
  }, [active]);

  const key = feedKey(category, dateFilter, debouncedSearch, city);
  useEffect(() => {
    if (!active || loadedKey.current === key) return;
    fetchFeed(key, null);
  }, [active, key, fetchFeed]);

  return {
    search, setSearch, category, setCategory, dateFilter, setDateFilter, city, setCity, cities,
    feed, feedStatus, feedHasMore: Boolean(cursor),
    /** True once any page of the feed has arrived. */
    feedLoaded: loadedKey.current !== null,
    loadMoreFeed: () => { if (cursor && feedStatus === "ready") fetchFeed(key, cursor); },
    retryFeed: () => fetchFeed(key, null),
  };
}

export type FeedState = ReturnType<typeof useFeed>;

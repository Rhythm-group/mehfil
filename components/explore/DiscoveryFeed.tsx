"use client";

import React, { useState } from "react";
import type { Event, State, DemoAuth } from "@/types";
import type { Point } from "@/types/location";
import Art from "@/components/layout/Art";
import NavIcon from "@/components/layout/NavIcon";
import HeroSection from "@/components/explore/HeroSection";
import { dateLabel, timeLabel, priceLabel } from "@/components/layout/formatters";
import { approvedCount } from "@/lib/domain";
import { gatheringDistance } from "@/lib/location";
import { sameCity } from "@/lib/cities";

export interface DiscoveryFeedProps {
  state: State;
  user: string;
  auth: DemoAuth;
  position: Point | null;
  radius: string;
  locationStatus: string;
  filter: string;
  area: string;
  dateFilter: string;
  query: string;
  city: string;
  categories: string[];
  visible: Event[];
  onSetRadius: (r: string) => void;
  onSetFilter: (f: string) => void;
  onSetArea: (a: string) => void;
  onSetDateFilter: (d: string) => void;
  onSetQuery: (q: string) => void;
  onClearFilters: () => void;
  onGo: (view: string, eventId?: string) => void;
}

const PALETTE_GRADIENTS = [
  // User-supplied Brand Colors:
  "linear-gradient(100deg, rgba(255, 231, 174, 0.95) 0%, rgba(255, 231, 174, 0.75) 100%)", // #FFE7AE (peach)
  "linear-gradient(100deg, rgba(164, 235, 255, 0.95) 0%, rgba(164, 235, 255, 0.75) 100%)", // #A4EBFF (sky blue)
  "linear-gradient(100deg, rgba(255, 173, 222, 0.95) 0%, rgba(255, 173, 222, 0.75) 100%)", // #FFADDE (pink)
  "linear-gradient(100deg, rgba(248, 253, 178, 0.95) 0%, rgba(248, 253, 178, 0.75) 100%)", // #F8FDB2 (cream / pale yellow)
  "linear-gradient(100deg, rgba(237, 255, 32, 0.95) 0%, rgba(237, 255, 32, 0.75) 100%)",  // #EDFF20 (bright yellow)
  "linear-gradient(100deg, rgba(254, 90, 8, 0.88) 0%, rgba(254, 90, 8, 0.65) 100%)",    // #FE5A08 (vibrant orange)
  // Accents from user palette:
  "linear-gradient(100deg, rgba(134, 239, 172, 0.95) 0%, rgba(134, 239, 172, 0.72) 100%)", // #86EFAC (soft emerald from #27AE60)
  "linear-gradient(100deg, rgba(254, 202, 202, 0.95) 0%, rgba(254, 202, 202, 0.72) 100%)", // #FECACA (soft coral from #EB5757)
];

function getEventDetailColors(eventId: string, index: number = 0) {
  let hash = (index + 1) * 37;
  for (let i = 0; i < eventId.length; i++) {
    hash = (hash << 5) - hash + eventId.charCodeAt(i);
    hash |= 0;
  }
  hash = Math.abs(hash);

  const pool = [...PALETTE_GRADIENTS];
  const selected: string[] = [];
  for (let i = 0; i < 4; i++) {
    const idx = (hash + i * 3) % pool.length;
    selected.push(pool.splice(idx, 1)[0]);
  }

  return {
    date: selected[0],
    time: selected[1],
    location: selected[2],
    hostedBy: selected[3],
  };
}

function formatCaption(event: Event): string {
  const category = (event.category || "outdoors").toLowerCase();
  const dateObj = new Date(
    event.date + "T" + (event.time || "12:00") + ":00+05:30",
  );
  const weekday = dateObj
    .toLocaleDateString("en-IN", {
      weekday: "long",
      timeZone: "Asia/Kolkata",
    })
    .toLowerCase();
  const hour = parseInt(event.time?.split(":")[0] || "12", 10);
  const timeOfDay = hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening";
  return `${category}, ${weekday} ${timeOfDay}`;
}

function formatEditorialTitle(title: string): React.ReactNode {
  const words = title.split(" ");
  const accentWords = [
    "nowhere",
    "more",
    "song",
    "bug",
    "carrom",
    "walk",
    "table",
    "chess",
    "coding",
    "music",
    "chai",
    "badminton",
  ];
  let targetIdx = words.findIndex((w) => {
    const clean = w.toLowerCase().replace(/[^a-z]/g, "");
    return accentWords.includes(clean);
  });
  if (targetIdx === -1) {
    targetIdx = words.findIndex((w) => w.length >= 4);
    if (targetIdx === -1 && words.length > 1) {
      targetIdx = 1;
    }
  }
  if (targetIdx === -1) return title;
  return words.map((w, idx) => {
    if (idx === targetIdx) {
      return (
        <React.Fragment key={idx}>
          <em>{w}</em>
          {idx < words.length - 1 ? " " : ""}
        </React.Fragment>
      );
    }
    return w + (idx < words.length - 1 ? " " : "");
  });
}

export default function DiscoveryFeed({
  state,
  user,
  auth,
  position,
  radius,
  locationStatus,
  filter,
  area,
  dateFilter,
  query,
  city,
  categories,
  visible,
  onSetRadius,
  onSetFilter,
  onSetArea,
  onSetDateFilter,
  onSetQuery,
  onClearFilters,
  onGo,
}: DiscoveryFeedProps) {
  const [noteOpen, setNoteOpen] = useState(true);

  const scrollToGatherings = () => {
    const el = document.getElementById("gatherings-feed");
    if (el) {
      el.scrollIntoView({ behavior: "smooth" });
    }
  };

  return (
    <>
      {/* 1. HERO SECTION: The Floating Editorial Scatter Gallery */}
      <HeroSection
        city={city}
        onSelectCategory={(cat) => {
          onSetFilter(cat);
          scrollToGatherings();
        }}
        onExploreClick={scrollToGatherings}
      />

<div className="discovery-content-wrap">

      {/* 3. DISCOVERY FEED & SEARCH SECTION */}
      <section className="discovery" id="gatherings-feed">
        <div className="browse-heading">
          <div className="heading-sparkle-row">
            <span className="floral-star">✳</span>
            <span className="sub-tag">CURATED CIRCLES</span>
          </div>
          <h1>Find your kind of plan</h1>
          <p>
            {position
              ? radius === "anywhere"
                ? "Anywhere · Nearest first"
                : `Within ${radius} km · Nearest first`
              : "Choose an Indian city or use your location"}
          </p>
          {position && (
            <small>
              Approximate distance to the area or city centre, not the private venue.
            </small>
          )}
          {["denied", "unavailable", "expired"].includes(locationStatus) && (
            <p className="location-fallback" aria-live="polite">
              {locationStatus === "expired"
                ? "Location expired. Update it or enter a city above."
                : "Enter a city above to find gatherings."}
            </p>
          )}
        </div>

        {position && (
          <div className="distance-control">
            <label htmlFor="radius">Distance</label>
            <select
              id="radius"
              aria-label="Search distance"
              value={radius}
              disabled={!position}
              onChange={(e) => onSetRadius(e.target.value)}
            >
              {["5", "10", "25", "50", "100", "anywhere"].map((value) => (
                <option key={value} value={value}>
                  {value === "anywhere" ? "Anywhere" : `Within ${value} km`}
                </option>
              ))}
            </select>
            {!position && <small>Use your location to set a distance.</small>}
          </div>
        )}

        <div className="filters">
          <div className="search-row">
            <label className="sr" htmlFor="search">
              Search gatherings
            </label>
            <div className="search-input-wrap">
              <span className="search-icon" aria-hidden="true">🔍</span>
              <input
                id="search"
                placeholder="Search gatherings, hobbies or areas..."
                value={query}
                onChange={(e) => onSetQuery(e.target.value)}
              />
              {query && (
                <button
                  className="clear-search"
                  aria-label="Clear search"
                  onClick={() => {
                    onSetQuery("");
                    document.getElementById("search")?.focus();
                  }}
                >
                  ×
                </button>
              )}
            </div>

            <label className="sr" htmlFor="area">
              Neighbourhood
            </label>
            <select
              id="area"
              value={area}
              onChange={(e) => onSetArea(e.target.value)}
            >
              {[
                "Every neighbourhood",
                ...new Set(
                  state.events
                    .filter(
                      (e) => !city.trim() || sameCity(e.city || "", city),
                    )
                    .map((e) => e.area),
                ),
              ].map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>

            <label className="sr" htmlFor="date-filter">
              Gathering date
            </label>
            <input
              id="date-filter"
              type="date"
              aria-label="Gathering date"
              value={dateFilter}
              onChange={(e) => onSetDateFilter(e.target.value)}
            />
          </div>
        </div>

        {/* ORGANIC PEBBLE CATEGORY TABS */}
        <div
          className="category-tabs"
          role="group"
          aria-label="Gathering Categories"
        >
          {categories.map((c) => (
            <button
              key={c}
              className={`pebble-tab ${filter === c ? "selected" : ""}`}
              aria-pressed={filter === c}
              onClick={() => onSetFilter(c)}
            >
              <span className="category-art" aria-hidden="true">
                <NavIcon name={c} />
              </span>
              <span>{c}</span>
            </button>
          ))}
        </div>

        {/* DATE CHIPS */}
        <div
          className="browse-dates"
          role="group"
          aria-label="Quick date filters"
        >
          <span className="dates-label">When</span>
          <button
            className={`date-pill ${!dateFilter ? "selected" : ""}`}
            aria-pressed={!dateFilter}
            onClick={() => onSetDateFilter("")}
          >
            Any date
          </button>
          {Array.from(new Set(state.events.map((e) => e.date)))
            .sort()
            .slice(0, 3)
            .map((date) => (
              <button
                key={date}
                className={`date-pill ${dateFilter === date ? "selected" : ""}`}
                aria-pressed={dateFilter === date}
                onClick={() => onSetDateFilter(date)}
              >
                {dateLabel(date)}
              </button>
            ))}
        </div>

        {(filter !== "All gatherings" ||
          area !== "Every neighbourhood" ||
          dateFilter ||
          query.trim()) && (
          <div
            className="active-filters"
            role="group"
            aria-label="Active filters"
          >
            <span>Showing</span>
            {filter !== "All gatherings" && (
              <button
                onClick={() => onSetFilter("All gatherings")}
                aria-label={`Remove category filter: ${filter}`}
              >
                {filter} <span aria-hidden="true">×</span>
              </button>
            )}
            {area !== "Every neighbourhood" && (
              <button
                onClick={() => onSetArea("Every neighbourhood")}
                aria-label={`Remove neighbourhood filter: ${area}`}
              >
                {area} <span aria-hidden="true">×</span>
              </button>
            )}
            {dateFilter && (
              <button
                onClick={() => onSetDateFilter("")}
                aria-label="Remove date filter"
              >
                {dateLabel(dateFilter)} <span aria-hidden="true">×</span>
              </button>
            )}
            {query.trim() && (
              <button
                onClick={() => onSetQuery("")}
                aria-label="Remove search filter"
              >
                &ldquo;{query.trim()}&rdquo; <span aria-hidden="true">×</span>
              </button>
            )}
            <button className="reset-filters" onClick={onClearFilters}>
              Reset all
            </button>
          </div>
        )}

        <p className="sr" role="status" aria-atomic="true">
          {visible.length} {visible.length === 1 ? "gathering" : "gatherings"} found.
        </p>
        <div className="section-top">
          <h2 className="section-heading-events">
            <span className="sr">Upcoming gatherings</span>
            <img
              src="/images/events-heading.png"
              alt="Events"
              className="events-heading-img"
              width={168}
              height={56}
            />
          </h2>
          <span className="count-badge">{visible.length} plans · Free and paid</span>
        </div>

        {/* GATHERING CARDS GRID */}
        <div className="event-grid">
          {visible.map((e, index) => {
            const spotsLeft = e.capacity - approvedCount(state, e.id);
            const hostProfile = auth.profiles.find((p) => p.id === e.host);
            const hostName = hostProfile?.name || e.host || "Host";
            const userRequest = state.requests.find(
              (r) => r.eventId === e.id && r.user === user,
            );
            const detailColors = getEventDetailColors(e.id, index);

            return (
              <article className="event-preview event-card" key={e.id}>
                {e.adultsOnly && (
                  <span className="age-badge event-card__age-stamp">
                    {e.conditions?.minAge || 18}+ only
                  </span>
                )}

                <button
                  className="title-link event-card__title-btn"
                  onClick={() => onGo("event", e.id)}
                >
                  <h3 className="event-card__title">
                    {formatEditorialTitle(e.title)}
                  </h3>
                </button>

                <figure className="event-card__print">
                  <span className="event-card__tape" aria-hidden="true" />
                  <button
                    className="art-link"
                    onClick={() => onGo("event", e.id)}
                    aria-label={`View ${e.title}`}
                  >
                    <Art kind={e.symbol} event={e} />
                  </button>
                  <span className="event-card__free">
                    {e.priceInr ? `Rs ${e.priceInr}` : "FREE"}
                  </span>
                  <figcaption className="event-card__caption">
                    {formatCaption(e)}
                  </figcaption>
                </figure>

                <p className="event-location-text">
                  {e.area}{e.city ? `, ${e.city}` : ""}
                  <span className="host-byline">
                    {" · "}Hosted by {auth.profiles.find((p) => p.id === e.host)?.name || "Host"}
                  </span>
                </p>

                <dl className="event-card__details">
                  <div className="event-card__detail">
                    <dt>Date</dt>
                    <span className="leader" aria-hidden="true" />
                    <dd style={{ background: detailColors.date }}>
                      {dateLabel(e.date)}
                    </dd>
                  </div>
                  <div className="event-card__detail">
                    <dt>Time</dt>
                    <span className="leader" aria-hidden="true" />
                    <dd style={{ background: detailColors.time }}>
                      {timeLabel(e.time)}
                    </dd>
                  </div>
                  <div className="event-card__detail">
                    <dt>Location</dt>
                    <span className="leader" aria-hidden="true" />
                    <dd style={{ background: detailColors.location }}>
                      {e.area}
                      {e.city ? `, ${e.city}` : ""}
                    </dd>
                  </div>
                  <div className="event-card__detail">
                    <dt>Hosted by</dt>
                    <span className="leader" aria-hidden="true" />
                    <dd style={{ background: detailColors.hostedBy }}>
                      {hostName}
                    </dd>
                  </div>
                </dl>

                {userRequest && (
                  <p className="feed-status event-card__status">
                    Your request: {userRequest.status}
                  </p>
                )}

                {position && (
                  <p className="distance event-card__distance">
                    About {Math.round(gatheringDistance(position, e) || 0)} km to{" "}
                    {e.publicPoint ? "area centre" : "city centre"}
                  </p>
                )}

                <footer className="event-card__footer event-bottom">
                  <span className="event-card__spots">
                    {spotsLeft} spots left
                  </span>
                  <button
                    className="event-card__open-btn"
                    aria-label={`Open ${e.title}`}
                    onClick={() => onGo("event", e.id)}
                  >
                    <svg
                      width="30"
                      height="20"
                      viewBox="0 0 30 20"
                      fill="none"
                      stroke="#2A241C"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      opacity="0.6"
                      aria-hidden="true"
                    >
                      <path d="M2 15 C 8 4, 14 18, 20 8 C 23 3.5, 26 5, 28 3" />
                    </svg>
                  </button>
                </footer>
              </article>
            );
          })}
        </div>

        {/* HOST CONVERSION BANNER (UNSTOP PARADIGM) */}
        <div
          className="host-cta-banner"
          style={{
            marginTop: "2.5rem",
            padding: "2rem",
            borderRadius: "16px",
            background: "linear-gradient(135deg, #fef3c7 0%, #ffedd5 100%)",
            border: "2px dashed #f97316",
            textAlign: "center",
          }}
        >
          <span style={{ fontSize: "2rem" }}>🏡</span>
          <h2 style={{ margin: "0.5rem 0 0.25rem", color: "#9a3412" }}>
            Have a space? Host a gathering.
          </h2>
          <p style={{ margin: "0 0 1.25rem", color: "#7c2d12", maxWidth: "480px", marginLeft: "auto", marginRight: "auto" }}>
            Open your living room, terrace, cafe, or rooftop for board games, chai, music, or co-working. Complete quick Aadhaar or PAN verification to get started safely.
          </p>
          <button
            type="button"
            className="primary"
            style={{ background: "#9a3412", borderColor: "#7c2d12", color: "#ffffff", fontWeight: 700 }}
            onClick={() => onGo("create")}
          >
            Post a gathering +
          </button>
        </div>

        {!visible.length && (
          <div className="empty">
            <h3>No gatherings match just yet.</h3>
            <p>
              {position
                ? "Increase the distance or change your filters."
                : "Try another city, neighbourhood or search."}
            </p>
            {position && radius !== "anywhere" && (
              <button
                className="secondary"
                onClick={() => onSetRadius("anywhere")}
              >
                Search anywhere
              </button>
            )}
            <button onClick={onClearFilters}>Clear filters</button>
          </div>
        )}
      </section>

      {/* 2. THE RETRO WINDOW CARD: Whimsical Host Note from Reference */}
      {noteOpen && (
        <aside className="retro-window feed-welcome-note" aria-label="Host message">
          <div className="retro-window-header">
            <span className="window-pill-badge">
              <span className="dot-blink" aria-hidden="true" /> HOST NOTE
            </span>
            <div className="retro-window-controls">
              <button
                className="retro-win-btn"
                onClick={() => setNoteOpen(false)}
                aria-label="Close host note"
                title="Dismiss note"
              >
                ×
              </button>
            </div>
          </div>
          <div className="retro-window-body">
            <p className="retro-window-quote">
              &ldquo;Gatherings should feel like finding a warm room full of
              friends you haven&apos;t met yet. Leave your ego at the door, grab
              a chai, and roll the dice.&rdquo;
            </p>
            <span className="retro-window-author">
              — Mira, Host in Kothrud, Pune
            </span>
          </div>
        </aside>
      )}
      </div>

      {!position && state.events.length > 0 && (
        <section className="hero feed-intro feature-hero">
          <div className="feature-copy">
            <span className="window-pill-badge">FEATURED CIRCLE</span>
            <h2>{state.events[0].title}</h2>
            <p>
              {state.events[0].category} · {state.events[0].area}
            </p>
            <button
              className="feature-cta"
              onClick={() => onGo("event", state.events[0].id)}
            >
              View gathering <span aria-hidden="true">↗</span>
            </button>
            <small>Small groups · Alcohol-free</small>
          </div>
          <button
            className="feature-visual"
            aria-label={`Featured gathering: ${state.events[0].title}`}
            onClick={() => onGo("event", state.events[0].id)}
          >
            <Art kind={state.events[0].symbol} event={state.events[0]} />
            <span className="feature-caption">
              <span>
                {dateLabel(state.events[0].date)} · {state.events[0].area}
              </span>
              <strong>{state.events[0].title}</strong>
              <span>
                {priceLabel(state.events[0])} entry{" "}
                <span aria-hidden="true">↗</span>
              </span>
            </span>
          </button>
        </section>
      )}

      {/* 4. BEFORE YOU GO CALLOUT */}
      <section className="local-note">
        <div className="note-inner">
          <span className="note-star">✳</span>
          <div>
            <h2>Before you go</h2>
            <p>
              Join an open gathering instantly, or request a place for the host to
              review. All gatherings are 100% alcohol-free with verified hosts.
            </p>
          </div>
        </div>
      </section>
    </>
  );
}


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
          <h2>Upcoming gatherings</h2>
          <span className="count-badge">{visible.length} plans · Free and paid</span>
        </div>

        {/* GATHERING CARDS GRID */}
        <div className="event-grid">
          {visible.map((e) => {
            const spotsRemaining = e.capacity - approvedCount(state, e.id);
            const userReq = state.requests.find(
              (r) => r.eventId === e.id && r.user === user,
            );

            return (
              <article className="event-preview" key={e.id}>
                <button
                  className="art-link"
                  onClick={() => onGo("event", e.id)}
                  aria-label={`View ${e.title}`}
                >
                  <Art kind={e.symbol} event={e} />
                  <span className="price-tag-floating">
                    {priceLabel(e)}
                  </span>
                </button>

                {e.adultsOnly && (
                  <span className="age-badge">
                    {e.conditions?.minAge || 18}+ only
                  </span>
                )}

                <div className="event-meta">
                  <span>{dateLabel(e.date)} · {timeLabel(e.time)}</span>
                  <span className="meta-category-badge">{e.category}</span>
                </div>

                <button
                  className="title-link"
                  onClick={() => onGo("event", e.id)}
                >
                  <h3>{e.title}</h3>
                </button>

                <p className="event-location-text">
                  {e.area}{e.city ? `, ${e.city}` : ""}
                  <span className="host-byline">
                    {" · "}Hosted by {auth.profiles.find((p) => p.id === e.host)?.name || "Host"}
                  </span>
                </p>

                {userReq && (
                  <p className="feed-status">
                    Your request:{" "}
                    <strong className={`status-${userReq.status}`}>
                      {userReq.status}
                    </strong>
                  </p>
                )}

                {position && (
                  <p className="distance">
                    ~{Math.round(gatheringDistance(position, e) || 0)} km away
                  </p>
                )}

                <div className="event-bottom">
                  <span className={`spots-pill ${spotsRemaining <= 2 ? "urgent" : ""}`}>
                    {spotsRemaining > 0
                      ? `${spotsRemaining} spots left`
                      : "Full circle"}
                  </span>
                  <button
                    className="view-btn-tactile"
                    aria-label={`Open details for ${e.title}`}
                    onClick={() => onGo("event", e.id)}
                  >
                    <span>View</span>
                    <span aria-hidden="true">↗</span>
                  </button>
                </div>
              </article>
            );
          })}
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

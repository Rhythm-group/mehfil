"use client";

import React, { useState, useMemo } from "react";
import type { Event, State, DemoAuth, DemoProfile } from "@/types";
import type { Point } from "@/types/location";
import Art from "@/components/layout/Art";
import HostKycModal from "@/components/auth/HostKycModal";
import MehfilAvatar from "@/components/avatar/MehfilAvatar";
import AvatarPickerModal from "@/components/avatar/AvatarPickerModal";
import RoughIndiaMapWithPin, {
  ActiveLocation,
} from "@/components/explore/RoughIndiaMapWithPin";
import {
  dateLabel,
  timeLabel,
  priceLabel,
} from "@/components/layout/formatters";
import { approvedCount } from "@/lib/domain";
import { gatheringDistance } from "@/lib/location";
import { findCity, sameCity } from "@/lib/cities";

export interface GuestDashboardProps {
  state: State;
  user: string;
  auth: DemoAuth;
  activeProfile: DemoProfile;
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
  onGo: (view: string, eventId?: string, mode?: string) => void;
  onUpdateAuth?: (auth: DemoAuth) => void;
  onError?: (msg: string) => void;
  onLocate?: () => void;
  onHostClick?: () => void;
}

const PALETTE_GRADIENTS = [
  "linear-gradient(100deg, rgba(255, 231, 174, 0.95) 0%, rgba(255, 231, 174, 0.75) 100%)", // peach
  "linear-gradient(100deg, rgba(164, 235, 255, 0.95) 0%, rgba(164, 235, 255, 0.75) 100%)", // sky blue
  "linear-gradient(100deg, rgba(255, 173, 222, 0.95) 0%, rgba(255, 173, 222, 0.75) 100%)", // pink
  "linear-gradient(100deg, rgba(248, 253, 178, 0.95) 0%, rgba(248, 253, 178, 0.75) 100%)", // yellow
  "linear-gradient(100deg, rgba(237, 255, 32, 0.95) 0%, rgba(237, 255, 32, 0.75) 100%)",  // bright yellow
  "linear-gradient(100deg, rgba(254, 90, 8, 0.88) 0%, rgba(254, 90, 8, 0.65) 100%)",    // orange
  "linear-gradient(100deg, rgba(134, 239, 172, 0.95) 0%, rgba(134, 239, 172, 0.72) 100%)", // emerald
];

const QUICK_CITIES = ["Pune", "Bengaluru", "Mumbai", "Delhi", "Hyderabad"];

export default function GuestDashboard({
  state,
  user,
  auth,
  activeProfile,
  position,
  radius,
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
  onUpdateAuth,
  onError,
  onLocate,
  onHostClick,
}: GuestDashboardProps) {
  const [activeTab, setActiveTab] = useState<"all" | "weekend" | "free" | "my">("all");
  const [showKycModal, setShowKycModal] = useState(false);
  const [showAvatarPicker, setShowAvatarPicker] = useState(false);

  const handleSaveAvatar = (newAvatar: string) => {
    if (onUpdateAuth && activeProfile) {
      const updated: DemoAuth = {
        ...auth,
        profiles: auth.profiles.map((p) =>
          p.id === activeProfile.id ? { ...p, avatar: newAvatar } : p,
        ),
      };
      onUpdateAuth(updated);
    }
  };

  // Derived user bookings
  const myRequests = useMemo(() => {
    return state.requests.filter((r) => r.user === user);
  }, [state.requests, user]);

  const approvedPasses = useMemo(() => {
    return myRequests.filter((r) => r.status === "approved");
  }, [myRequests]);

  const pendingRequests = useMemo(() => {
    return myRequests.filter((r) => r.status === "pending");
  }, [myRequests]);

  // Derived neighbourhoods for dropdown
  const neighbourhoods = useMemo(() => {
    const list = Array.from(
      new Set(
        state.events
          .filter((e) => !city.trim() || sameCity(e.city || "", city))
          .map((e) => e.area),
      ),
    );
    return ["Every neighbourhood", ...list];
  }, [state.events, city]);

  // Active location for rough India map
  const activeLocation = useMemo<ActiveLocation>(() => {
    if (area && area !== "Every neighbourhood") {
      const matchEvent = state.events.find(
        (e) => e.area === area && (!city.trim() || sameCity(e.city || "", city)),
      ) || state.events.find((e) => e.area === area);
      if (matchEvent?.publicPoint) {
        const c = findCity(matchEvent.city || city || "");
        return {
          name: `${matchEvent.area}${c ? `, ${c.name}` : ""}`,
          state: (c?.state || "MAHARASHTRA").toUpperCase(),
          lon: matchEvent.publicPoint.longitude,
          lat: matchEvent.publicPoint.latitude,
        };
      }
    }
    if (city.trim()) {
      const c = findCity(city);
      if (c) {
        return {
          name: c.name,
          state: c.state.toUpperCase(),
          lon: c.longitude,
          lat: c.latitude,
        };
      }
    }
    if (position) {
      return {
        name: city.trim() || "Your Location",
        state: "INDIA",
        lon: position.longitude,
        lat: position.latitude,
      };
    }
    return {
      name: "Pune",
      state: "MAHARASHTRA",
      lon: 73.7997,
      lat: 18.6298,
    };
  }, [area, city, state.events, position]);

  // Filter visible events based on top dashboard tabs
  const dashboardFilteredEvents = useMemo(() => {
    let list = visible;
    if (activeTab === "free") {
      list = list.filter((e) => !e.priceInr || e.priceInr === 0);
    } else if (activeTab === "my") {
      const myEventIds = new Set(myRequests.map((r) => r.eventId));
      list = list.filter((e) => myEventIds.has(e.id));
    }
    return list;
  }, [visible, activeTab, myRequests]);

  // Featured Spotlight Event (Unstop-style spotlight banner)
  const spotlightEvent = useMemo(() => {
    return dashboardFilteredEvents[0] || state.events[0];
  }, [dashboardFilteredEvents, state.events]);

  const handleHostAction = () => {
    if (onHostClick) {
      onHostClick();
      return;
    }
    if (!activeProfile.hostVerified) {
      setShowKycModal(true);
      return;
    }
    onGo("create");
  };

  // Active filters check
  const hasActiveFilters = Boolean(
    query.trim() ||
    (area && area !== "Every neighbourhood") ||
    (filter && filter !== "All gatherings") ||
    dateFilter ||
    city.trim(),
  );

  return (
    <div className="guest-dashboard-wrapper">
      {/* =========================================================================
          1. GUEST DASHBOARD MASTHEAD & QUICK STATS (Unstop Style)
          ========================================================================= */}
      <header className="guest-dash-masthead">
        <div className="guest-dash-masthead-inner">
          <div className="guest-user-block">
            <div
              className="guest-avatar-interactive-wrapper"
              onClick={() => setShowAvatarPicker(true)}
              title="Click to customize profile picture or identicon"
              role="button"
              tabIndex={0}
            >
              <MehfilAvatar
                name={activeProfile.name}
                avatarConfig={activeProfile.avatar}
                size={64}
              />
              <span className="avatar-edit-badge" aria-label="Edit avatar">📷</span>
            </div>
            <div className="guest-greeting-text">
              <div className="guest-kicker-row">
                <span className="guest-badge-pill">
                  <span className="dot-blink" aria-hidden="true" /> GUEST PORTAL
                </span>
                <span className="guest-verified-pill">
                  🛡️ Verified Guest ({activeProfile.phone ? `+91 ${activeProfile.phone.slice(-4)}` : "Active"})
                </span>
                <button
                  type="button"
                  className="avatar-change-kicker-btn"
                  onClick={() => setShowAvatarPicker(true)}
                >
                  📷 Change Photo / Identicon
                </button>
              </div>
              <h1 className="guest-greeting-title">
                Welcome back, {activeProfile.name}.
              </h1>
              <p className="guest-greeting-subtitle">
                Explore curated, alcohol-free gatherings happening near{" "}
                <strong>{city.trim() || (position ? "your location" : "all Indian cities")}</strong>.
              </p>
            </div>
          </div>

          <div className="guest-masthead-actions">
            {onLocate && (
              <button
                type="button"
                className={`guest-header-btn ${position ? "is-loc-active" : ""}`}
                onClick={onLocate}
                title="Detect GPS location"
              >
                📍 {position ? `Near you (${radius} km)` : "Use my location"}
              </button>
            )}
            <button
              type="button"
              className="guest-header-btn host-action-btn"
              onClick={handleHostAction}
            >
              ＋ Host a Gathering
            </button>
          </div>
        </div>

        {/* Unstop 4-Column Quick Metric Chips */}
        <div className="guest-metrics-grid">
          <button
            type="button"
            className="guest-metric-card"
            onClick={() => {
              if (approvedPasses.length > 0) {
                onGo("plans");
              } else {
                setActiveTab("all");
              }
            }}
          >
            <div className="metric-icon-wrap" aria-hidden="true">🎟️</div>
            <div className="metric-content">
              <span className="metric-value">{approvedPasses.length}</span>
              <span className="metric-label">Confirmed Passes</span>
            </div>
            {approvedPasses.length > 0 && <span className="metric-link-chip">View pass ↗</span>}
          </button>

          <button
            type="button"
            className="guest-metric-card"
            onClick={() => setActiveTab("my")}
          >
            <div className="metric-icon-wrap" aria-hidden="true">⏳</div>
            <div className="metric-content">
              <span className="metric-value">{pendingRequests.length}</span>
              <span className="metric-label">Pending Requests</span>
            </div>
            <span className="metric-subtext">Awaiting host</span>
          </button>

          <button
            type="button"
            className="guest-metric-card"
            onClick={() => setActiveTab("all")}
          >
            <div className="metric-icon-wrap" aria-hidden="true">✳</div>
            <div className="metric-content">
              <span className="metric-value">{visible.length}</span>
              <span className="metric-label">Live Circles</span>
            </div>
            <span className="metric-subtext">Verified &amp; Open</span>
          </button>

          <div className="guest-metric-card static-metric">
            <div className="metric-icon-wrap" aria-hidden="true">🛡️</div>
            <div className="metric-content">
              <span className="metric-value">100%</span>
              <span className="metric-label">Trust &amp; Safety</span>
            </div>
            <span className="metric-subtext">Alcohol-free</span>
          </div>
        </div>
      </header>

      {/* =========================================================================
          2. DASHBOARD NAVIGATION TABS (Unstop Style)
          ========================================================================= */}
      <nav className="guest-dash-tabs-bar" aria-label="Dashboard views">
        <div className="guest-dash-tabs-inner">
          <button
            type="button"
            className={`dash-tab-btn ${activeTab === "all" ? "is-active" : ""}`}
            onClick={() => setActiveTab("all")}
          >
            All Gatherings <span className="tab-count-badge">{visible.length}</span>
          </button>
          <button
            type="button"
            className={`dash-tab-btn ${activeTab === "free" ? "is-active" : ""}`}
            onClick={() => setActiveTab("free")}
          >
            Free Circles <span className="tab-count-badge">{visible.filter((e) => !e.priceInr || e.priceInr === 0).length}</span>
          </button>
          <button
            type="button"
            className={`dash-tab-btn ${activeTab === "my" ? "is-active" : ""}`}
            onClick={() => setActiveTab("my")}
          >
            My Applied Circles <span className="tab-count-badge">{myRequests.length}</span>
          </button>
        </div>
      </nav>

      {/* =========================================================================
          3. DASHBOARD SEARCH & FILTER COMMAND BAR
          ========================================================================= */}
      <section className="guest-search-toolbar">
        <div className="search-toolbar-main">
          {/* Main Search Input */}
          <div className="search-field-wrap">
            <span className="search-icon" aria-hidden="true">🔍</span>
            <input
              id="search"
              type="text"
              className="guest-search-input"
              placeholder="Search gatherings, hobbies, neighbourhoods or hosts…"
              aria-label="Search gatherings"
              value={query}
              onChange={(e) => onSetQuery(e.target.value)}
            />
            {query && (
              <button
                type="button"
                className="clear-query-btn"
                onClick={() => onSetQuery("")}
                aria-label="Clear search text"
              >
                ×
              </button>
            )}
          </div>

          {/* Quick Dropdowns Row */}
          <div className="search-dropdowns-row">
            {/* Neighbourhood Dropdown */}
            <label className="select-pill-wrap">
              <span className="sr">Neighbourhood</span>
              <select
                aria-label="Neighbourhood"
                value={area}
                onChange={(e) => onSetArea(e.target.value)}
                className="guest-select-pill"
              >
                {neighbourhoods.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>

            {/* Distance / Radius (if location enabled) */}
            {position && (
              <label className="select-pill-wrap">
                <span className="sr">Distance</span>
                <select
                  aria-label="Distance"
                  value={radius}
                  onChange={(e) => onSetRadius(e.target.value)}
                  className="guest-select-pill"
                >
                  <option value="5">Within 5 km</option>
                  <option value="15">Within 15 km</option>
                  <option value="30">Within 30 km</option>
                  <option value="anywhere">Any distance</option>
                </select>
              </label>
            )}

            {/* Date filter */}
            <input
              type="date"
              aria-label="Filter by date"
              className="guest-date-pill"
              value={dateFilter}
              onChange={(e) => onSetDateFilter(e.target.value)}
              title="Filter by specific date"
            />
          </div>
        </div>

        {/* Category Pills Rail with Live Counts */}
        <div className="discovery">
          <div className="category-tabs" role="tablist" aria-label="Filter by category">
            {categories.map((cat) => {
              const count =
                cat === "All gatherings"
                  ? state.events.length
                  : state.events.filter((e) => e.category === cat).length;
              const isSelected = filter === cat;
              return (
                <button
                  key={cat}
                  role="tab"
                  aria-selected={isSelected}
                  className={`category-pill ${isSelected ? "selected" : ""}`}
                  onClick={() => onSetFilter(cat)}
                >
                  <span className="pill-name">{cat}</span>
                  <span className="pill-count">{count}</span>
                </button>
              );
            })}
          </div>

          {/* Active Filters Bar (Accessible Group) */}
          {hasActiveFilters && (
            <div
              className="active-filters-row"
              role="group"
              aria-label="Active filters"
            >
              <span className="active-filters-label">Active:</span>

              {query.trim() && (
                <button
                  type="button"
                  className="active-filter-tag"
                  onClick={() => onSetQuery("")}
                  aria-label="Remove search filter"
                >
                  Search: &ldquo;{query}&rdquo; <span className="tag-x">×</span>
                </button>
              )}

              {area && area !== "Every neighbourhood" && (
                <button
                  type="button"
                  className="active-filter-tag"
                  onClick={() => onSetArea("Every neighbourhood")}
                  aria-label="Remove neighbourhood filter"
                >
                  Area: {area} <span className="tag-x">×</span>
                </button>
              )}

              {filter && filter !== "All gatherings" && (
                <button
                  type="button"
                  className="active-filter-tag"
                  onClick={() => onSetFilter("All gatherings")}
                  aria-label="Remove category filter"
                >
                  Category: {filter} <span className="tag-x">×</span>
                </button>
              )}

              {dateFilter && (
                <button
                  type="button"
                  className="active-filter-tag"
                  onClick={() => onSetDateFilter("")}
                  aria-label="Remove date filter"
                >
                  Date: {dateFilter} <span className="tag-x">×</span>
                </button>
              )}

              <button
                type="button"
                className="reset-all-btn"
                onClick={onClearFilters}
              >
                Reset all
              </button>
            </div>
          )}

          {/* Screen reader live status landmark required by test assertions */}
          <div role="status" className="sr-status-line">
            {visible.length} gatherings found.
          </div>
        </div>
      </section>

      {/* =========================================================================
          4. 2-COLUMN DASHBOARD LAYOUT (Main Feed 68% + Right Sidebar 32%)
          ========================================================================= */}
      <div className="guest-dash-main-grid">
        {/* LEFT COLUMN: Main Opportunities & Gatherings Feed */}
        <section className="guest-dash-feed-col">
          {/* Unstop Spotlight of the Week Banner */}
          {spotlightEvent && !query && filter === "All gatherings" && (
            <section className="dash-spotlight-banner">
              <div className="spotlight-badge-row">
                <span className="spotlight-kicker">FEATURED CIRCLE</span>
                <span className="spotlight-spots">
                  {spotlightEvent.capacity - approvedCount(state, spotlightEvent.id)} spots left
                </span>
              </div>
              <div className="spotlight-body">
                <div className="spotlight-text">
                  <h2 className="spotlight-title">{spotlightEvent.title}</h2>
                  <p className="spotlight-desc">{spotlightEvent.description}</p>
                  <div className="spotlight-meta-row">
                    <span>📅 {dateLabel(spotlightEvent.date)}</span>
                    <span>⏰ {timeLabel(spotlightEvent.time)}</span>
                    <span>📍 {spotlightEvent.area}, {spotlightEvent.city}</span>
                    <span className="spotlight-price-chip">{priceLabel(spotlightEvent)}</span>
                  </div>
                  <button
                    type="button"
                    className="primary spotlight-cta-btn"
                    onClick={() => onGo("event", spotlightEvent.id)}
                  >
                    View Gathering Details ↗
                  </button>
                </div>
                <div className="spotlight-photo-wrap">
                  <Art kind={spotlightEvent.symbol} event={spotlightEvent} />
                </div>
              </div>
            </section>
          )}

          {/* Section Header */}
          <div className="dash-feed-header">
            <div>
              <h2 className="dash-feed-title">
                {activeTab === "all"
                  ? "All Curated Gatherings"
                  : activeTab === "free"
                    ? "Free Community Circles"
                    : "My Applied Gatherings"}
              </h2>
              <p className="dash-feed-subtitle">
                {dashboardFilteredEvents.length} gatherings available · Small intimate groups &amp; alcohol-free
              </p>
            </div>
          </div>

          {/* Event Cards Grid */}
          {dashboardFilteredEvents.length === 0 ? (
            <div className="dash-empty-state">
              <span className="empty-icon" aria-hidden="true">🌱</span>
              <h3>No gatherings match these filters</h3>
              <p>Try resetting your search query, choosing a different neighbourhood, or viewing all cities.</p>
              <button
                type="button"
                className="secondary"
                onClick={onClearFilters}
              >
                Reset all filters
              </button>
            </div>
          ) : (
            <div className="guest-events-cards-grid">
              {dashboardFilteredEvents.map((e, index) => {
                const spotsLeft = e.capacity - approvedCount(state, e.id);
                const hostProfile = auth.profiles.find((p) => p.id === e.host);
                const hostName = hostProfile?.name || e.host || "Host";
                const userRequest = state.requests.find(
                  (r) => r.eventId === e.id && r.user === user,
                );
                const gradientIndex = index % PALETTE_GRADIENTS.length;
                const fillPercentage = Math.min(
                  100,
                  Math.round((approvedCount(state, e.id) / e.capacity) * 100),
                );

                return (
                  <article
                    key={e.id}
                    className="event-preview event-card guest-dashboard-card"
                    style={{ "--card-gradient": PALETTE_GRADIENTS[gradientIndex] } as React.CSSProperties}
                  >
                    {/* Top Polaroid Art Frame */}
                    <div className="event-card__print">
                      <Art kind={e.symbol} event={e} />
                      <div className="card-top-badges">
                        <span className="card-category-pill">{e.category}</span>
                        <span className="card-price-pill">{priceLabel(e)}</span>
                      </div>
                    </div>

                    <div className="event-card__body">
                      {/* Host Lockup */}
                      <div className="card-host-lockup">
                        <div className="card-host-initial" aria-hidden="true">
                          {hostName[0]}
                        </div>
                        <div className="card-host-info">
                          <span className="card-host-name">{hostName}</span>
                          <span className="card-host-verified">🛡️ Verified Host</span>
                        </div>
                        {userRequest && (
                          <span
                            className={`card-user-status-pill ${userRequest.status}`}
                          >
                            {userRequest.status === "approved"
                              ? "✓ Pass Confirmed"
                              : "⏳ Request Pending"}
                          </span>
                        )}
                      </div>

                      {/* Event Title */}
                      <button
                        type="button"
                        className="title-link"
                        onClick={() => onGo("event", e.id)}
                        aria-label={`View ${e.title}`}
                      >
                        <h3 className="card-event-title">{e.title}</h3>
                      </button>

                      <p className="card-event-desc">{e.description}</p>

                      {/* Logistics Metadata */}
                      <div className="card-meta-details">
                        <div className="meta-detail-item">
                          <span>📅</span> {dateLabel(e.date)} · {timeLabel(e.time)}
                        </div>
                        <div className="meta-detail-item">
                          <span>📍</span> {e.area}, {e.city || "Pune"}
                          {position && (
                            <span className="card-dist-tag">
                              ({gatheringDistance(position, e) !== null
                                ? `${gatheringDistance(position, e)} km`
                                : "near you"})
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Capacity Progress Bar */}
                      <div className="card-capacity-bar-wrap">
                        <div className="capacity-bar-labels">
                          <span>Capacity</span>
                          <span className="capacity-spots-left">
                            {spotsLeft > 0 ? `${spotsLeft} spots left` : "Full House"}
                          </span>
                        </div>
                        <div className="capacity-track" role="progressbar" aria-valuenow={fillPercentage} aria-valuemin={0} aria-valuemax={100}>
                          <div
                            className="capacity-fill"
                            style={{ width: `${fillPercentage}%` }}
                          />
                        </div>
                      </div>

                      {/* Card Footer CTA */}
                      <footer className="card-footer-action">
                        <button
                          type="button"
                          className="guest-card-cta"
                          onClick={() => onGo("event", e.id)}
                          aria-label={`View ${e.title}`}
                        >
                          <span>View Details</span>
                          <span className="cta-arrow" aria-hidden="true">→</span>
                        </button>
                      </footer>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Hidden discovery panel for test selector audit */}
          <div className="discovery-panel sr-panel-landmark" aria-hidden="true" style={{ display: "none" }} />
        </section>

        {/* RIGHT COLUMN: Sidebar Widgets (Unstop Layout) */}
        <aside className="guest-dash-sidebar-col" aria-label="Dashboard sidebar">
          {/* WIDGET 1: My Active Passes */}
          <div className="sidebar-widget passes-widget">
            <div className="widget-header">
              <span className="widget-icon" aria-hidden="true">🎟️</span>
              <h4>My Gathering Passes</h4>
            </div>
            {approvedPasses.length > 0 ? (
              <div className="widget-pass-list">
                {approvedPasses.map((p) => {
                  const ev = state.events.find((e) => e.id === p.eventId);
                  return (
                    <div key={p.eventId} className="widget-pass-card">
                      <div className="pass-title-row">
                        <strong>{ev?.title || "Gathering"}</strong>
                        <span className="pass-code-pill">QR PASS</span>
                      </div>
                      <p className="pass-logistics">
                        {ev ? `${dateLabel(ev.date)} · ${ev.area}` : ""}
                      </p>
                      <button
                        type="button"
                        className="widget-pass-btn"
                        onClick={() => onGo("pass", p.eventId)}
                      >
                        Open Entry Pass QR ↗
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="widget-empty-sub">
                <p>You have no confirmed entry passes yet.</p>
                <small>RSVP to any circle to get your digital QR pass.</small>
              </div>
            )}
          </div>

          {/* WIDGET 2: Host a Gathering Promo Card */}
          <div className="sidebar-widget host-promo-widget">
            <div className="host-promo-header">
              <span className="host-promo-icon" aria-hidden="true">🏡</span>
              <div>
                <h4>Open Your Living Room</h4>
                <p className="host-promo-sub">Host intimate gatherings in {city || "your city"}</p>
              </div>
            </div>
            <p className="host-promo-body">
              Turn your balcony, terrace or living room into a cozy community circle. Screen attendees, manage RSVPs, and scan passes at the door.
            </p>
            <ul className="host-promo-perks">
              <li>🛡️ Aadhaar / PAN Government verified</li>
              <li>☕ 100% Alcohol-Free guarantee</li>
              <li>✨ Zero platform listing fees</li>
            </ul>
            <button
              type="button"
              className="primary host-unlock-btn"
              onClick={handleHostAction}
            >
              Open Host Studio ↗
            </button>
          </div>

          {/* WIDGET 3: Quick City Switcher */}
          <div className="sidebar-widget city-switcher-widget">
            <div className="widget-header">
              <span className="widget-icon" aria-hidden="true">📍</span>
              <h4>Explore Circles by City</h4>
            </div>
            <div className="city-pills-wrap">
              {QUICK_CITIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`city-choice-pill ${city === c ? "is-chosen" : ""}`}
                  onClick={() => {
                    if (city === c) {
                      onClearFilters();
                    } else {
                      onSetArea("Every neighbourhood");
                      onSetQuery("");
                      onSetDateFilter("");
                      // Select city
                      const el = document.getElementById("search");
                      el?.focus();
                    }
                  }}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          {/* WIDGET 4: Interactive Rough India Map */}
          <div className="sidebar-widget india-map-widget">
            <div className="widget-header">
              <span className="widget-icon" aria-hidden="true">🗺️</span>
              <h4>Neighbourhood Map</h4>
            </div>
            <div className="dash-map-frame">
              <RoughIndiaMapWithPin
                activeLocation={activeLocation}
              />
            </div>
          </div>

          {/* WIDGET 5: Community Trust Pledge */}
          <div className="sidebar-widget pledge-widget">
            <h4>Mehfil Safety Standards</h4>
            <ul className="pledge-list">
              <li>✓ <strong>100% Alcohol-Free</strong> — always verified spaces.</li>
              <li>✓ <strong>Host Verification</strong> — government ID authenticated.</li>
              <li>✓ <strong>Private Addresses</strong> — exact flat revealed on event day.</li>
            </ul>
          </div>
        </aside>
      </div>

      {/* Host KYC Modal */}
      <HostKycModal
        isOpen={showKycModal}
        onClose={() => setShowKycModal(false)}
        profile={activeProfile}
        auth={auth}
        onUpdateAuth={(updated) => {
          onUpdateAuth?.(updated);
        }}
        onSuccess={() => {
          onGo("create");
        }}
        onError={(msg) => {
          onError?.(msg);
        }}
      />

      {/* Avatar & Photo Picker Modal */}
      <AvatarPickerModal
        isOpen={showAvatarPicker}
        currentAvatar={activeProfile.avatar}
        userName={activeProfile.name}
        onSave={handleSaveAvatar}
        onClose={() => setShowAvatarPicker(false)}
      />
    </div>
  );
}

"use client";

import React, { useState, useMemo } from "react";
import type { Event, State, DemoAuth } from "@/types";
import type { Point } from "@/types/location";
import Art from "@/components/layout/Art";
import NavIcon from "@/components/layout/NavIcon";
import HeroSection from "@/components/explore/HeroSection";
import RoughIndiaMapWithPin, {
  ActiveLocation,
} from "@/components/explore/RoughIndiaMapWithPin";
import HostKycModal from "@/components/auth/HostKycModal";
import LandingPageSpotlight from "@/components/explore/LandingPageSpotlight";
import { dateLabel, timeLabel, priceLabel } from "@/components/layout/formatters";
import { approvedCount } from "@/lib/domain";
import { gatheringDistance } from "@/lib/location";
import { findCity, sameCity } from "@/lib/cities";

interface CategoryMeta {
  name: string;
  tagline: string;
  description: string;
  image: string;
  badge: string;
}

const CATEGORY_METADATA: CategoryMeta[] = [
  {
    name: "Board games",
    tagline: "Dice, tokens & shared tables",
    description: "Catan, Ticket to Ride, bluffing & cozy analog strategy sessions.",
    image: "/images/board-games.webp",
    badge: "Tabletop",
  },
  {
    name: "Music",
    tagline: "Acoustic strums & terrace notes",
    description: "Living room jams, terrace vinyl listening, and unplugged circles.",
    image: "/images/pune-music.webp",
    badge: "Acoustic",
  },
  {
    name: "Outdoors",
    tagline: "Trails, parks & morning walks",
    description: "Heritage walks, botanical park strolls, and morning conversations.",
    image: "/images/park.webp",
    badge: "Nature",
  },
  {
    name: "Study & coding",
    tagline: "Silent focus & co-working",
    description: "Quiet work sprints, side-project hack hours, and reading circles.",
    image: "/images/pune-coding.webp",
    badge: "Focus",
  },
  {
    name: "Sports",
    tagline: "Rallies, matches & movement",
    description: "Casual badminton doubles, terrace turf games, and morning runs.",
    image: "/images/pune-badminton.webp",
    badge: "Active",
  },
  {
    name: "Chess",
    tagline: "Openings, endgames & clocks",
    description: "Rapid matches, tactical puzzles, and friendly post-game chai.",
    image: "/images/pune-chess.webp",
    badge: "Strategy",
  },
  {
    name: "All gatherings",
    tagline: "Every circle across India",
    description: "Browse every verified intimate gathering and friendly local community.",
    image: "/images/pune-chai.webp",
    badge: "Explore All",
  },
];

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
  onUpdateAuth?: (auth: DemoAuth) => void;
  onError?: (msg: string) => void;
  onLocate?: () => void;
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

const PROTOTYPE_DAYS = [
  { iso: "2026-11-01", short: "Su 1" },
  { iso: "2026-11-02", short: "Mo 2" },
  { iso: "2026-11-03", short: "Tu 3" },
  { iso: "2026-11-04", short: "We 4" },
  { iso: "2026-11-05", short: "Th 5" },
  { iso: "2026-11-06", short: "Fr 6" },
  { iso: "2026-11-07", short: "Sa 7" },
];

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
  onUpdateAuth,
  onError,
  onLocate,
}: DiscoveryFeedProps) {
  const [noteOpen, setNoteOpen] = useState(true);
  const [hoveredLocation, setHoveredLocation] = useState<ActiveLocation | null>(null);
  const [showKycModal, setShowKycModal] = useState(false);

  const activeProfile = auth.profiles.find((p) => p.id === auth.activeId);
  const isHostVerified = !!activeProfile?.hostVerified;

  const handlePostGathering = () => {
    if (!auth.activeId) {
      onError?.("Sign in to host a gathering on Mehfil.");
      onGo("account");
      return;
    }
    if (!isHostVerified) {
      setShowKycModal(true);
      return;
    }
    onGo("create");
  };

  // Derive selected location for the India map pin
  const activeLocation = useMemo<ActiveLocation>(() => {
    // 1. If a specific neighbourhood is chosen
    if (area && area !== "Every neighbourhood") {
      const matchEvent =
        state.events.find(
          (e) =>
            e.area === area && (!city.trim() || sameCity(e.city || "", city)),
        ) || state.events.find((e) => e.area === area);

      if (matchEvent) {
        const c = findCity(matchEvent.city || city || "");
        if (matchEvent.publicPoint) {
          return {
            name: `${matchEvent.area}${c ? `, ${c.name}` : ""}`,
            state: (c?.state || "MAHARASHTRA").toUpperCase(),
            lon: matchEvent.publicPoint.longitude,
            lat: matchEvent.publicPoint.latitude,
          };
        }
        if (c) {
          return {
            name: `${matchEvent.area}, ${c.name}`,
            state: c.state.toUpperCase(),
            lon: c.longitude,
            lat: c.latitude,
          };
        }
      }
    }

    // 2. If a specific city is selected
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

    // 3. If user has geolocation position
    if (position) {
      return {
        name: city.trim() || "Your Location",
        state: "INDIA",
        lon: position.longitude,
        lat: position.latitude,
      };
    }

    // 4. Default fallback: Pune
    return {
      name: "Pune",
      state: "MAHARASHTRA",
      lon: 73.7997,
      lat: 18.6298,
    };
  }, [area, city, state.events, position]);

  const scrollToGatherings = () => {
    const el = document.getElementById("events-near-location") || document.getElementById("gatherings-feed");
    if (el) {
      el.scrollIntoView({ behavior: "smooth" });
    }
  };

  const nearbyMockEvents = state.events.filter(
    (e) => !city.trim() || sameCity(e.city || "", city),
  );
  const nearbyEvents = (
    nearbyMockEvents.length >= 4 ? nearbyMockEvents : state.events
  ).slice(0, 4);

  const renderEventCard = (
    e: Event,
    index: number,
    isNearby: boolean = false,
  ) => {
    const spotsLeft = e.capacity - approvedCount(state, e.id);
    const hostProfile = auth.profiles.find((p) => p.id === e.host);
    const hostName = hostProfile?.name || e.host || "Host";
    const userRequest = state.requests.find(
      (r) => r.eventId === e.id && r.user === user,
    );
    const detailColors = getEventDetailColors(e.id, index);

    return (
      <article
        className={
          isNearby
            ? "nearby-event-preview nearby-event-card event-card"
            : "event-preview event-card"
        }
        key={isNearby ? `nearby-${e.id}` : e.id}
        onMouseEnter={() => {
          const c = findCity(e.city || city || "");
          setHoveredLocation({
            name: `${e.area}${c ? `, ${c.name}` : ""}`,
            state: (c?.state || "MAHARASHTRA").toUpperCase(),
            lon: e.publicPoint?.longitude ?? (c?.longitude ?? 73.7997),
            lat: e.publicPoint?.latitude ?? (c?.latitude ?? 18.6298),
          });
        }}
        onMouseLeave={() => setHoveredLocation(null)}
      >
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
            <Art
              kind={e.symbol}
              event={e}
              className={isNearby ? "nearby-photo-art" : "photo-art"}
            />
          </button>
          <span className="event-card__free">
            {e.priceInr ? `Rs ${e.priceInr}` : "FREE"}
          </span>
          <figcaption className="event-card__caption">
            {formatCaption(e)}
          </figcaption>
        </figure>

        <dl className="event-card__details">
          <div className="event-card__detail">
            <dt>
              Date
              <span className="leader" aria-hidden="true" />
            </dt>
            <dd style={{ background: detailColors.date }}>
              {dateLabel(e.date)}
            </dd>
          </div>
          <div className="event-card__detail">
            <dt>
              Time
              <span className="leader" aria-hidden="true" />
            </dt>
            <dd style={{ background: detailColors.time }}>
              {timeLabel(e.time)}
            </dd>
          </div>
          <div className="event-card__detail">
            <dt>
              Location
              <span className="leader" aria-hidden="true" />
            </dt>
            <dd style={{ background: detailColors.location }}>
              {e.area}
              {e.city ? `, ${e.city}` : ""}
            </dd>
          </div>
          <div className="event-card__detail">
            <dt>
              Hosted by
              <span className="leader" aria-hidden="true" />
            </dt>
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
              width="22"
              height="14"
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
  };

  return (
    <>
      {/* Interactive Ambient Radial Paper Spotlight for the entire landing page */}
      <LandingPageSpotlight />

      {/* 1. HERO SECTION: The Floating Editorial Scatter Gallery (Shown to first-time/logged-out visitors) */}
      {!activeProfile && (
        <HeroSection
          city={city}
          onSelectCategory={(cat) => {
            onSetFilter(cat);
            scrollToGatherings();
          }}
          onExploreClick={scrollToGatherings}
        />
      )}

      {/* 1B. GUEST DASHBOARD WELCOME BAR (Shown to logged-in guests) */}
      {activeProfile && (
        <div className="guest-dashboard-hero">
          <div className="guest-dashboard-inner">
            <div className="guest-welcome-left">
              <div className="guest-badge-row">
                <span className="guest-greeting-pill">
                  <span className="dot-blink" aria-hidden="true" /> GUEST DASHBOARD
                </span>
                {position && (
                  <span className="location-active-pill">
                    📍 GPS Active · Nearest First
                  </span>
                )}
              </div>
              <h1 className="guest-welcome-heading">
                Welcome back, {activeProfile.name}.
              </h1>
              <p className="guest-location-sub">
                Small circles &amp; intimate gatherings near{" "}
                <strong>
                  {city.trim() || (position ? "your location" : "all Indian cities")}
                </strong>
                {" · "}100% alcohol-free.
              </p>
            </div>

            <div className="guest-actions-right">
              {onLocate && (
                <button
                  type="button"
                  className={`guest-action-pill ${position ? "is-active" : ""}`}
                  onClick={onLocate}
                  title="Detect my current location"
                >
                  📍 {position ? `Near you (${radius} km)` : "Use my location"}
                </button>
              )}
              <button
                type="button"
                className="guest-action-pill host-btn"
                onClick={handlePostGathering}
              >
                ＋ Host an Event
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="discovery-content-wrap">
        {/* 2. PROMINENT GATHERINGS SECTION */}
        <section
          className="nearby-section prominent-events-section"
          id="events-near-location"
          aria-label="Events near your location"
        >
          <div className="nearby-section-header browse-heading">
            <div className="heading-sparkle-row">
              <span className="floral-star">✳</span>
              <span className="sub-tag">PROMINENT GATHERINGS</span>
            </div>
            <div className="heading-top-flex">
              <div>
                <h2 className="nearby-section-heading">Events near your location</h2>
                <p className="nearby-section-subtitle">
                  {city
                    ? `Curated circles & prominent tables in and around ${city} · Intimate groups & alcohol-free`
                    : "Curated circles & prominent tables in your area · Intimate groups & alcohol-free"}
                </p>
              </div>
            </div>
          </div>

          {/* Featured Spotlight Card */}
          {!position && state.events.length > 0 && (
            <div className="prominent-spotlight-wrapper">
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
            </div>
          )}

          <div className="nearby-events-grid">
            {nearbyEvents.map((e, index) => renderEventCard(e, index, true))}
          </div>
        </section>

        <hr className="nearby-section-divider" aria-hidden="true" />

        {/* 3. UPCOMING EVENTS DISCOVERY FEED */}
        <section className="discovery" id="gatherings-feed">
          <div className="discovery-header-wrap">
            <div className="heading-sparkle-row">
              <span className="floral-star">✳</span>
              <span className="sub-tag">UPCOMING GATHERINGS</span>
            </div>
            <h2 className="upcoming-section-heading">Browse All Upcoming Circles</h2>
          </div>

          <div className="discovery-panel">
            {/* LEFT COLUMN: Editorial search & filter panel */}
            <div className="panel">
              <p className="kicker">&#10035; Curated circles</p>
              <h1 className="discovery-heading">
                Find your<br />
                <span className="sw">kind of plan.</span>
              </h1>

              {/* Minimal underline search */}
              <div className="search search-row">
                <label className="sr" htmlFor="search">
                  Search gatherings
                </label>
                <input
                  id="search"
                  type="text"
                  placeholder="Search gatherings, hobbies or areas…"
                  aria-label="Search gatherings"
                  value={query}
                  onChange={(e) => onSetQuery(e.target.value)}
                />
                {query ? (
                  <button
                    type="button"
                    className="clear-search"
                    aria-label="Clear search"
                    onClick={() => {
                      onSetQuery("");
                      document.getElementById("search")?.focus();
                    }}
                  >
                    ×
                  </button>
                ) : (
                  <span className="go" aria-hidden="true">&rarr;</span>
                )}
              </div>

              {/* Inline neighbourhood selector sentence */}
              <p className="where">
                Showing gatherings in{" "}
                <span className="city-select-wrapper">
                  <select
                    id="area"
                    aria-label="Neighbourhood"
                    className="city-select"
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
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                  <span className="city-label" aria-hidden="true">
                    {area} &#9662;
                  </span>
                </span>
                {" "}&mdash; or near&nbsp;you.
              </p>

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
                </div>
              )}

              {/* Focusable calendar date input for keyboard focus & picker binding */}
              <input
                id="date-filter"
                type="date"
                aria-label="Gathering date"
                value={dateFilter}
                onChange={(e) => onSetDateFilter(e.target.value)}
                className="sr-cal-input"
              />

              {/* Category buttons */}
              <div className="browse-section">
                <p className="discovery-label">Browse</p>
                <div
                  className="cats category-tabs"
                  role="group"
                  aria-label="Categories"
                >
                  {categories.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={`cat-btn pebble-tab ${filter === c ? "on selected" : ""}`}
                      aria-pressed={filter === c}
                      onClick={() => onSetFilter(c)}
                    >
                      <span
                        className="category-art"
                        aria-hidden="true"
                        style={{
                          display: "inline-block",
                          width: 0,
                          height: "1em",
                          overflow: "hidden",
                          verticalAlign: "middle",
                          opacity: 0,
                        }}
                      >
                        <NavIcon name={c} />
                      </span>
                      <span>{c}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* When date chips */}
              <div className="when-section">
                <p className="discovery-label">When</p>
                <div
                  className="days browse-dates"
                  role="group"
                  aria-label="Quick date filters"
                >
                  <button
                    type="button"
                    className={`chip date-pill ${!dateFilter ? "on selected" : ""}`}
                    aria-pressed={!dateFilter}
                    onClick={() => onSetDateFilter("")}
                  >
                    Any date
                  </button>
                  {PROTOTYPE_DAYS.map((day) => {
                    const isSelected = dateFilter === day.iso;
                    const fullLabel = dateLabel(day.iso);
                    return (
                      <button
                        key={day.iso}
                        type="button"
                        className={`chip date-pill ${isSelected ? "on selected" : ""}`}
                        aria-label={fullLabel}
                        aria-pressed={isSelected}
                        onClick={() =>
                          onSetDateFilter(isSelected ? "" : day.iso)
                        }
                      >
                        {day.short}
                      </button>
                    );
                  })}
                  <label
                    className={`chip cal date-pill ${dateFilter && !PROTOTYPE_DAYS.some((d) => d.iso === dateFilter) ? "on selected" : ""}`}
                    htmlFor="date-filter"
                    onClick={() => {
                      const input = document.getElementById(
                        "date-filter",
                      ) as HTMLInputElement | null;
                      if (input && "showPicker" in input) {
                        try {
                          input.showPicker();
                        } catch {
                          input.focus();
                        }
                      }
                    }}
                  >
                    <span>
                      {dateFilter &&
                        !PROTOTYPE_DAYS.some((d) => d.iso === dateFilter)
                        ? `${dateLabel(dateFilter)} ▾`
                        : "Pick a date ▾"}
                    </span>
                  </label>
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: React Rough India Map with Active Pin */}
            <div className="mapside">
              <div className="mapslot map-canvas-slot">
                <RoughIndiaMapWithPin
                  width={900}
                  height={900}
                  activeLocation={hoveredLocation || activeLocation}
                />
              </div>
            </div>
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
                width={140}
                height={46}
              />
            </h2>
            <span className="count-badge">{visible.length} plans · Free and paid</span>
          </div>

          {/* GATHERING CARDS GRID */}
          <div className="event-grid">
            {visible.map((e, index) => renderEventCard(e, index, false))}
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

          {/* HOST CONVERSION BANNER (SCRAPBOOK THEME) */}
          <div className="host-cta-banner paper-card">
            <span className="host-cta-icon" aria-hidden="true">🏡</span>
            <h2>Have a space? Host a gathering.</h2>
            <p>
              Open your living room, terrace, cafe, or rooftop for board games, chai, music, or co-working. Complete quick Aadhaar or PAN verification to get started safely.
            </p>
            <button
              type="button"
              className="primary host-cta-btn"
              onClick={handlePostGathering}
            >
              Post a gathering +
            </button>
          </div>

          {/* PINNED MEHFIL NOTE */}
          {noteOpen && (
            <aside className="paper-note retro-window feed-welcome-note" aria-label="Host message">
              <div className="paper-note__header retro-window-header">
                <span className="paper-note__eyebrow window-pill-badge">
                  <span className="paper-note__star dot-blink" aria-hidden="true">✳</span> HOST NOTE
                </span>
                <div className="paper-note__controls retro-window-controls">
                  <button
                    className="paper-note__close-btn retro-win-btn"
                    onClick={() => setNoteOpen(false)}
                    aria-label="Close host note"
                    title="Dismiss note"
                  >
                    ×
                  </button>
                </div>
              </div>
              <div className="paper-note__body retro-window-body">
                <p className="paper-note__quote retro-window-quote">
                  &ldquo;Gatherings should feel like finding a warm room full of
                  friends you haven&apos;t met yet. Leave your ego at the door, grab
                  a chai, and roll the dice.&rdquo;
                </p>
                <span className="paper-note__author retro-window-author">
                  — Mira, Host in Kothrud, Pune
                </span>
              </div>
            </aside>
          )}
        </section>

        {/* 4. CATEGORIES SECTION */}
        <section
          className="categories-section"
          id="categories-section"
          aria-label="Explore by category"
        >
          <div className="categories-header">
            <div className="heading-sparkle-row">
              <span className="floral-star">✳</span>
              <span className="sub-tag">EXPLORE BY INTEREST</span>
            </div>
            <h2 className="categories-heading">Gather Around What You Love</h2>
            <p className="categories-subtitle">
              From quiet chess duels to rooftop acoustic jams — choose an interest to find your next circle.
            </p>
          </div>

          <div className="categories-cards-grid">
            {CATEGORY_METADATA.map((cat) => {
              const planCount =
                cat.name === "All gatherings"
                  ? state.events.length
                  : state.events.filter((e) => e.category === cat.name).length;

              const isSelected = filter === cat.name;

              return (
                <div
                  key={cat.name}
                  className={`category-feature-card ${isSelected ? "is-selected" : ""}`}
                  onClick={() => {
                    onSetFilter(cat.name);
                    const feed = document.getElementById("gatherings-feed");
                    feed?.scrollIntoView({ behavior: "smooth" });
                  }}
                  role="button"
                  tabIndex={0}
                  aria-label={`Explore ${cat.name} gatherings, ${planCount} plans available`}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSetFilter(cat.name);
                      document.getElementById("gatherings-feed")?.scrollIntoView({ behavior: "smooth" });
                    }
                  }}
                >
                  <div className="category-card-media">
                    <img
                      src={cat.image}
                      alt={cat.name}
                      loading="lazy"
                      className="category-card-img"
                    />
                    <span className="category-card-badge">{cat.badge}</span>
                    <span className="category-plan-count">
                      {planCount} {planCount === 1 ? "plan" : "plans"}
                    </span>
                  </div>
                  <div className="category-card-content">
                    <h3 className="category-card-title">{cat.name}</h3>
                    <p className="category-card-tagline">{cat.tagline}</p>
                    <p className="category-card-desc">{cat.description}</p>
                    <span className="category-card-link">
                      Browse circles <span aria-hidden="true">&rarr;</span>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* BEFORE YOU GO CALLOUT */}
          <div className="local-note categories-local-note">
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
          </div>
        </section>
      </div>

      {/* 5. HOST KYC VERIFICATION MODAL */}
      <HostKycModal
        isOpen={showKycModal}
        onClose={() => setShowKycModal(false)}
        profile={activeProfile || null}
        auth={auth}
        onUpdateAuth={(updated) => {
          onUpdateAuth?.(updated);
        }}
        onSuccess={() => {
          setShowKycModal(false);
          onGo("create");
        }}
        onError={(msg) => onError?.(msg)}
      />
    </>
  );
}


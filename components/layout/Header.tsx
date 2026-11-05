"use client";

import React from "react";
import type { State, Profile } from "@/types";
import type { Point } from "@/types/location";
import CityPicker from "@/components/explore/CityPicker";
import NavIcon from "@/components/layout/NavIcon";

export interface HeaderProps {
  city: string;
  position: Point | null;
  locationStatus: string;
  onChooseCity: (city: string) => void;
  onLocate: () => void;
  displayView: string;
  mode: string;
  profile?: Profile | null;
  hostAllowed?: boolean;
  user: string;
  state: State;
  notice: string | null;
  onDismissNotice: () => void;
  onGo: (view: string, eventId?: string) => void;
  onSwitchMode: () => void;
  onHostClick?: () => void;
}

export default function Header({
  city,
  position,
  locationStatus,
  onChooseCity,
  onLocate,
  displayView,
  mode,
  profile,
  hostAllowed,
  user,
  state,
  notice,
  onDismissNotice,
  onGo,
  onSwitchMode,
  onHostClick,
}: HeaderProps) {
  const isLanding = !profile && displayView === "discover";
  const [isScrolled, setIsScrolled] = React.useState(false);

  React.useEffect(() => {
    if (!isLanding) return;
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 30);
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [isLanding]);

  return (
    <>
      <a
        className="skip-link"
        href="#main-content"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main-content")?.focus();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            document.getElementById("main-content")?.focus();
          }
        }}
      >
        Skip to content
      </a>

      <header
        className={`header masthead ${
          isLanding
            ? `is-landing-header ${isScrolled ? "is-scrolled" : ""}`
            : "is-dashboard-header"
        }`}
        role="banner"
      >
        <div className="masthead-inner">
          <div className="masthead-brand">
            <button
              className="wordmark"
              onClick={() => onGo("discover")}
              aria-label="Mehfil Home"
            >
              mehfil<span className="wordmark-star">✳</span>
            </button>

            <div className="city-label">
              <CityPicker
                label="City"
                value={city}
                onChange={onChooseCity}
                onLocate={onLocate}
                locating={locationStatus === "locating"}
                placeholder={position ? "Near you" : "All Indian cities"}
              />
              {city && (
                <button
                  className="city-reset"
                  onClick={() => onChooseCity("")}
                  aria-label="Show all cities"
                >
                  ×
                </button>
              )}
            </div>
          </div>

          <nav className="masthead-nav" aria-label="Main navigation">
            <button
              className={`nav-link ${displayView === "discover" ? "active" : ""}`}
              aria-current={displayView === "discover" ? "page" : undefined}
              onClick={() => {
                if (displayView === "discover") {
                  const feed =
                    document.getElementById("events-near-location") ||
                    document.getElementById("gatherings-feed");
                  if (feed) {
                    feed.scrollIntoView({ behavior: "smooth" });
                    return;
                  }
                }
                onGo("discover");
              }}
            >
              <NavIcon name="Discover" />
              <span>Discover</span>
            </button>
            <button
              className={`nav-link ${displayView === "plans" ? "active" : ""}`}
              aria-current={displayView === "plans" ? "page" : undefined}
              onClick={() => onGo("plans")}
            >
              <NavIcon name="My gatherings" />
              <span>My gatherings</span>
            </button>
            <button
              className={`nav-link ${displayView === "account" ? "active" : ""}`}
              aria-current={displayView === "account" ? "page" : undefined}
              onClick={() => onGo("account")}
            >
              <NavIcon name="Profile" />
              <span>Profile</span>
            </button>
          </nav>

          <div className="masthead-actions">
            <button
              className="mode host-mode-btn"
              onClick={onHostClick ? onHostClick : onSwitchMode}
              title={mode === "guest" ? "Host a gathering" : "Browse gatherings"}
            >
              <span>{mode === "guest" ? "Host a Gathering" : "Browse gatherings"}</span>{" "}
              <span aria-hidden="true">↗</span>
            </button>

            <div className="account-actions">
              <button
                className={`account-link-btn ${profile ? "is-user" : "is-signin"}`}
                onClick={() => onGo("account")}
              >
                {profile ? (
                  <>
                    <span className="user-avatar-initial">{profile.name[0]}</span>
                    <span className="user-name-text">{profile.name}</span>
                  </>
                ) : (
                  "Sign in"
                )}
              </button>
              {profile && (
                <button
                  className="updates-btn"
                  onClick={() => onGo("notifications")}
                  title="Your gathering updates"
                >
                  Updates
                  {state.requests.filter(
                    (r) =>
                      r.user === user ||
                      state.events.some((e) => e.id === r.eventId && e.host === user),
                  ).length > 0 && (
                    <span className="updates-count">
                      {
                        state.requests.filter(
                          (r) =>
                            r.user === user ||
                            state.events.some((e) => e.id === r.eventId && e.host === user),
                        ).length
                      }
                    </span>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      {notice && (
        <div className="notice" role="status">
          <span>{notice}</span>
          <button
            aria-label="Dismiss notification"
            onClick={onDismissNotice}
          >
            ×
          </button>
        </div>
      )}
    </>
  );
}

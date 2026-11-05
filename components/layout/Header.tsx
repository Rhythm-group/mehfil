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
  user,
  state,
  notice,
  onDismissNotice,
  onGo,
  onSwitchMode,
}: HeaderProps) {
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

      <header className="header masthead" role="banner">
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
            onClick={() => onGo("discover")}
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
          <button className="mode host-mode-btn" onClick={onSwitchMode}>
            {mode === "guest" ? "Host studio" : "Browse gatherings"}{" "}
            <span aria-hidden="true">↗</span>
          </button>

          <div className="account-actions">
            <button className="account-link-btn" onClick={() => onGo("account")}>
              {profile ? profile.name : "Sign in"}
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

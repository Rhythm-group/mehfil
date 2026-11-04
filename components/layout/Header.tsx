import type { State, DemoProfile } from "@/types";
import type { Point } from "@/types/location";
import NavIcon from "@/components/layout/NavIcon";
import CityPicker from "@/components/explore/CityPicker";

export interface HeaderProps {
  city: string;
  onChooseCity: (city: string) => void;
  onLocate: () => void;
  locationStatus: string;
  position: Point | null;
  displayView: string;
  mode: string;
  profile?: DemoProfile;
  hostAllowed: boolean;
  user: string;
  state: State;
  notice: string;
  onDismissNotice: () => void;
  onGo: (view: string, eventId?: string, mode?: string) => void;
  onSwitchMode: () => void;
}

export default function Header({
  city,
  onChooseCity,
  onLocate,
  locationStatus,
  position,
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
      >
        Skip to content
      </a>
      <header className="header">
        <button className="wordmark" onClick={() => onGo("discover")}>
          mehfil<span>✳</span>
        </button>
        <div className="city-label">
          <div>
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
        <nav aria-label="Main navigation">
          <button
            className={displayView === "discover" ? "active" : ""}
            aria-current={displayView === "discover" ? "page" : undefined}
            onClick={() => onGo("discover")}
          >
            <NavIcon name="Discover" />
            Discover
          </button>
          <button
            className={displayView === "plans" ? "active" : ""}
            aria-current={displayView === "plans" ? "page" : undefined}
            onClick={() => onGo("plans")}
          >
            <NavIcon name="My gatherings" />
            My gatherings
          </button>
          <button
            className={displayView === "account" ? "active" : ""}
            aria-current={displayView === "account" ? "page" : undefined}
            onClick={() => onGo("account")}
          >
            <NavIcon name="Profile" />
            Profile
          </button>
        </nav>
        <button className="mode" onClick={onSwitchMode}>
          {mode === "guest" ? "Host studio" : "Browse gatherings"}{" "}
          <span>↗</span>
        </button>
        <div className="account-actions">
          <button onClick={() => onGo("account")}>
            {profile ? profile.name + " · Profile" : "Sign in"}
          </button>
          {profile && (
            <button onClick={() => onGo("notifications")}>
              Updates{" "}
              {state.requests.filter(
                (r) =>
                  r.user === user ||
                  state.events.some((e) => e.id === r.eventId && e.host === user),
              ).length || ""}
            </button>
          )}
        </div>
      </header>
      {notice && (
        <div className="notice" role="status">
          {notice}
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

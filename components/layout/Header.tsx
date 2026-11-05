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
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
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

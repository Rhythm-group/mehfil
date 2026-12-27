"use client";

import { createContext, useContext } from "react";
import type { Profile } from "@/types/auth";
import type { Event, Request, State } from "@/types/domain";
import type { Route, View } from "./routes";
import type { FeedState } from "./useFeed";

type LinkProps = { href: string; onClick: (e: React.MouseEvent) => void };

export type LiveContextValue = FeedState & {
  // Navigation
  route: Route;
  /** Pass keepNotice when the message describes what just happened (e.g. "Profile saved.") and should follow the user. */
  go: (view: View, id?: string, next?: string, keepNotice?: boolean) => void;
  linkTo: (view: View, id?: string) => LinkProps;
  /** Send the user to sign-in/profile, then bring them back to `view`. */
  goThroughProfile: (view: View, id?: string) => void;
  returnTo: Route | null;
  setReturnTo: (route: Route | null) => void;
  inviteJoin: boolean;

  // Session and data
  state: State;
  setState: React.Dispatch<React.SetStateAction<State>>;
  profile: Profile | null;
  userId: string;
  /** Whether this browser holds a sign-in, even if the user's data couldn't be loaded. null until checked. */
  signedIn: boolean | null;
  reload: () => Promise<void>;
  clearPrivateData: () => void;

  // Actions and feedback
  busy: boolean;
  setBusy: (busy: boolean) => void;
  /** Runs an API action, reloads data and shows the success message; errors are shown and return false. */
  run: <T>(operation: () => Promise<T>, message: string | ((result: T) => string)) => Promise<boolean>;
  setNotice: (text: string) => void;
  showError: (error: unknown) => void;

  // Time in Asia/Kolkata
  today: string;
  nowTime: string;

  // The event the current route points at
  event: Event | undefined;
  eventLoading: boolean;
  mine: Request | undefined;
  isHost: boolean;
  hasRoom: boolean;
  /** The header tab the current screen was opened from. */
  section: "discover" | "plans" | "host" | "profile";

  // The public feed and its filters (useFeed) live here so they survive a visit to an event and back.
};

export const LiveContext = createContext<LiveContextValue | null>(null);

export function useLive() {
  const value = useContext(LiveContext);
  if (!value) throw new Error("useLive must be used inside <LiveApp>");
  return value;
}

export function EmptyIcon() {
  return <svg className="live-empty-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M4 5h16v15H4ZM8 3v4M16 3v4M4 10h16M9.5 14.5l5 0" /></svg>;
}

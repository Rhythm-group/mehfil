"use client";

import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import type { Profile } from "@/types/auth";
import type { Event, State } from "@/types/domain";
import { liveAuth, liveRequest } from "@/lib/api/live";
import { profileIsComplete } from "@/lib/live-flow";
import { SiteFooter, ThemeIcon, useLiveTheme } from "./SiteChrome";
import { LiveContext, type LiveContextValue } from "./LiveContext";
import { currentRoute, pathFor, routeFromPath, type Route, type View } from "./routes";
import DiscoverView from "./views/DiscoverView";
import EventView from "./views/EventView";
import HostView from "./views/HostView";
import PlansView from "./views/PlansView";
import ProfileView from "./views/ProfileView";
import ReviewsView from "./views/ReviewsView";
import RoomView from "./views/RoomView";

const emptyState: State = { events: [], requests: [], messages: [], reviews: [], reports: [] };
const EVENT_VIEWS: View[] = ["event", "room", "pass", "reviews", "checkin"];

// Screens only some people open are loaded on demand: check-in carries the QR scanner and the pass the
// QR generator, and the create form is for hosts. Everyone else never downloads them.
const CheckinView = lazy(() => import("./views/CheckinView"));
const PassView = lazy(() => import("./views/PassView"));
const CreateView = lazy(() => import("./views/CreateView"));

const screens: Record<View, React.ComponentType> = {
  discover: DiscoverView, event: EventView, profile: ProfileView, plans: PlansView, host: HostView,
  create: CreateView, room: RoomView, reviews: ReviewsView, pass: PassView, checkin: CheckinView,
};

function indiaNow() {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
  return { today: `${part("year")}-${part("month")}-${part("day")}`, nowTime: time };
}

export default function LiveApp({ initialView = "discover", initialId = "" }: { initialView?: View; initialId?: string }) {
  const [route, setRoute] = useState<Route>({ view: initialView, id: initialId });
  const [returnTo, setReturnTo] = useState<Route | null>(null);
  const [inviteJoin, setInviteJoin] = useState(false);
  const [state, setState] = useState<State>(emptyState);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [eventLoading, setEventLoading] = useState(Boolean(initialId));
  const [notice, setNoticeText] = useState("");
  const [noticeTone, setNoticeTone] = useState<"info" | "error">("info");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All gatherings");
  const [dateFilter, setDateFilter] = useState("any");
  const [theme, toggleTheme] = useLiveTheme();
  const reloadVersion = useRef(0);

  const setNotice = useCallback((text: string) => { setNoticeText(text); setNoticeTone("info"); }, []);
  const showError = useCallback((error: unknown) => { setNoticeText((error as Error)?.message || String(error)); setNoticeTone("error"); }, []);

  const clearPrivateData = useCallback(() => {
    reloadVersion.current++;
    setState(emptyState);
    setProfile(null);
  }, []);

  const reload = useCallback(async () => {
    const version = ++reloadVersion.current;
    const { data: { session } } = await liveAuth().auth.getSession();
    const [nextState, nextProfile] = await Promise.all([
      liveRequest<State>("/state"),
      session ? liveRequest<Profile>("/users/me") : Promise.resolve(null),
    ]);
    // Ignore a slower, older reload that finishes after a newer one (e.g. after sign-out).
    if (version === reloadVersion.current) {
      setState(nextState);
      setProfile(nextProfile);
    }
  }, []);

  // First load: read the URL, load data, and follow browser navigation, tab focus and sign-in changes.
  useEffect(() => {
    const readJoin = () => setInviteJoin(new URLSearchParams(window.location.search).get("join") === "1");
    setRoute(currentRoute());
    readJoin();
    const next = new URLSearchParams(window.location.search).get("next");
    if (window.location.pathname.replace(/\/+$/, "") === "/signin" && next) {
      try {
        const url = new URL(next, window.location.origin);
        if (url.origin === window.location.origin) setReturnTo(routeFromPath(url.pathname));
      } catch { /* Ignore invalid return paths. */ }
    }
    reload().catch(showError).finally(() => setReady(true));
    const onRoute = () => { setRoute(currentRoute()); readJoin(); };
    let lastReload = Date.now();
    const onVisible = () => {
      if (document.visibilityState !== "visible" || Date.now() - lastReload < 30000) return;
      lastReload = Date.now();
      reload().catch(showError);
    };
    let unsubscribe = () => {};
    try {
      const { data: { subscription } } = liveAuth().auth.onAuthStateChange((authEvent) => {
        if (authEvent === "SIGNED_OUT" || authEvent === "SIGNED_IN") {
          clearPrivateData();
          window.setTimeout(() => reload().catch(showError), 0);
        }
      });
      unsubscribe = () => subscription.unsubscribe();
    } catch {
      // The initial reload displays the configuration error in the page.
    }
    window.addEventListener("hashchange", onRoute);
    window.addEventListener("popstate", onRoute);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      unsubscribe();
      window.removeEventListener("hashchange", onRoute);
      window.removeEventListener("popstate", onRoute);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [reload, clearPrivateData, showError]);

  // Screens about one event fetch its latest details (including the address once it is revealed).
  useEffect(() => {
    if (!ready || !route.id || !EVENT_VIEWS.includes(route.view)) return;
    let active = true;
    setEventLoading(true);
    liveRequest<Event>(`/events/${encodeURIComponent(route.id)}`)
      .then((detail) => {
        if (active) setState((current) => ({ ...current, events: [...current.events.filter((item) => item.id !== detail.id), detail] }));
      })
      .catch(() => { /* The screen shows its own not-found state. */ })
      .finally(() => { if (active) setEventLoading(false); });
    return () => { active = false; };
  }, [ready, route.id, route.view, profile?.id]);

  const go: LiveContextValue["go"] = (view, id = route.id, next = "", keepNotice = false) => {
    setRoute({ view, id });
    if (!keepNotice) setNotice("");
    const path = pathFor(view, id);
    window.history.pushState(null, "", next ? `${path}?next=${encodeURIComponent(next)}` : path);
    setInviteJoin(false);
    window.scrollTo(0, 0);
    window.requestAnimationFrame(() => document.getElementById("main-content")?.focus({ preventScroll: true }));
  };

  const linkTo: LiveContextValue["linkTo"] = (view, id = "") => ({
    href: pathFor(view, id),
    onClick: (e) => {
      // Let modified clicks (new tab, new window) behave like normal links.
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      go(view, id);
    },
  });

  const goThroughProfile: LiveContextValue["goThroughProfile"] = (view, id = route.id) => {
    setReturnTo({ view, id });
    go("profile", id, pathFor(view, id));
  };

  const run: LiveContextValue["run"] = async (operation, message) => {
    setBusy(true);
    setNotice("");
    try {
      const result = await operation();
      const successMessage = typeof message === "function" ? message(result) : message;
      try {
        await reload();
        setNotice(successMessage);
      } catch {
        setNotice(`${successMessage} The latest information could not be loaded. Reload the page to try again.`);
      }
      return true;
    } catch (error) {
      showError(error);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const { today, nowTime } = indiaNow();
  const userId = profile?.id || "";
  const event = state.events.find((e) => e.id === route.id);
  const mine = state.requests.find((r) => r.eventId === route.id && r.user === userId);
  const isHost = !!event && event.host === userId;
  const hasRoom = event?.status !== "cancelled" && (isHost || mine?.status === "approved");

  if (!ready) return (
    <div className="live-shell" data-theme={theme}>
      <header className="live-header"><span className="wordmark">mehfil<span className="flower-glyph">✳</span></span></header>
      <main className="live-app" aria-busy="true">
        <p className="live-sr-only" role="status">Loading gatherings…</p>
        <div className="live-skeleton live-skeleton--title" aria-hidden="true" />
        <div className="live-skeleton live-skeleton--line" aria-hidden="true" />
        <div className="live-grid" aria-hidden="true">{[0, 1, 2, 3].map((i) => <div className="live-skeleton live-skeleton--card" key={i} />)}</div>
      </main>
    </div>
  );

  const value: LiveContextValue = {
    route, go, linkTo, goThroughProfile, returnTo, setReturnTo, inviteJoin,
    state, setState, profile, userId, reload, clearPrivateData,
    busy, setBusy, run, setNotice, showError,
    today, nowTime,
    event, eventLoading, mine, isHost, hasRoom,
    search, setSearch, category, setCategory, dateFilter, setDateFilter,
  };
  const Screen = screens[route.view];
  const accountLabel = !profile ? "Sign in" : profileIsComplete(profile) ? profile.name.split(" ")[0] : "Account";

  return (
    <LiveContext.Provider value={value}>
      <div className="live-shell" data-theme={theme}>
        <button className="live-skip" onClick={() => document.getElementById("main-content")?.focus()}>Skip to content</button>
        <header className="live-header">
          <a className="wordmark" {...linkTo("discover")}>mehfil<span className="flower-glyph">✳</span></a>
          <nav aria-label="Main navigation">
            <a aria-current={route.view === "discover" || (route.view === "event" && !isHost) ? "page" : undefined} {...linkTo("discover")}>Discover</a>
            <a aria-current={["plans", "room", "pass", "reviews"].includes(route.view) ? "page" : undefined} {...linkTo("plans")}>My gatherings</a>
            <a aria-current={["host", "create", "checkin"].includes(route.view) || (route.view === "event" && isHost) ? "page" : undefined} {...linkTo("host")}>Host</a>
            <a aria-current={route.view === "profile" ? "page" : undefined} {...linkTo("profile")}>{accountLabel}</a>
          </nav>
          <button className="live-theme-toggle" aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`} onClick={toggleTheme}><ThemeIcon theme={theme} /></button>
        </header>
        <main id="main-content" className="live-app" tabIndex={-1} aria-busy={busy || undefined}>
          {notice && <div className={`live-notice${noticeTone === "error" ? " live-notice--error" : ""}`} role={noticeTone === "error" ? "alert" : "status"}>
            {noticeTone === "error" && <svg className="live-notice-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5h.01" /></svg>}
            <p>{notice}</p>
            <button onClick={() => setNotice("")} aria-label="Dismiss message"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
          </div>}
          {/* Keyed by route so each screen starts fresh (form steps, chat, camera) when you arrive. */}
          <Suspense fallback={<p role="status" className="live-hint">Loading…</p>}>
            <Screen key={`${route.view}:${route.id}`} />
          </Suspense>
        </main>
        <SiteFooter />
      </div>
    </LiveContext.Provider>
  );
}

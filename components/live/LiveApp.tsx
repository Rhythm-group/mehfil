"use client";

import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import type { Profile } from "@/types/auth";
import type { Event, FeedPage, State } from "@/types/domain";
import { liveAuth, livePost, liveRequest } from "@/lib/api/live";
import { clearOfflineData, dropQueued, isNetworkError, loadSnapshot, queuedCheckIns, saveSnapshot } from "@/lib/offline";
import { profileIsComplete } from "@/lib/live-flow";
import { dropUnfinished } from "@/lib/hosting-setup";
import { Icon } from "./Art";
import Wordmark from "@/components/ui/Wordmark";
import SiteFooter from "@/components/ui/SiteFooter";
import { ThemeIcon, useLiveTheme } from "./SiteChrome";
import { LiveContext, type LiveContextValue } from "./LiveContext";
import NotificationBell from "./NotificationBell";
import { useFeed } from "./useFeed";
import { currentRoute, pathFor, PUBLIC_BROWSE, routeFromUrl, type Route, type View } from "./routes";
import DiscoverView from "./views/DiscoverView";
import EventView from "./views/EventView";
import HostView from "./views/HostView";
import PlansView from "./views/PlansView";
import ProfileView from "./views/ProfileView";
import ReviewsView from "./views/ReviewsView";
import RoomView from "./views/RoomView";
import PersonView from "./views/PersonView";

const emptyState: State = { events: [], requests: [], notifications: [], following: [], blocked: [] };

/** Messages for arriving from the link in a confirmation email (/signin?email=…). */
const EMAIL_RESULTS: Record<string, { text: string; error?: boolean }> = {
  confirmed: { text: "Your email is confirmed. We'll let you know when hosts reply and before your gatherings." },
  "link-expired": { text: "That confirmation link has expired or is for an older address. Send a new one from your profile.", error: true },
  error: { text: "Your email couldn't be confirmed just now. Try the link again in a few minutes.", error: true },
};
const EVENT_VIEWS: View[] = ["event", "room", "pass", "reviews", "checkin"];

// Screens only some people open are loaded on demand: check-in carries the QR scanner and the pass the
// QR generator, and the create form is for hosts. Everyone else never downloads them.
const CheckinView = lazy(() => import("./views/CheckinView"));
const PassView = lazy(() => import("./views/PassView"));
const CreateView = lazy(() => import("./views/CreateView"));

const screens: Record<View, React.ComponentType> = {
  discover: DiscoverView, event: EventView, profile: ProfileView, plans: PlansView, host: HostView,
  create: CreateView, room: RoomView, reviews: ReviewsView, pass: PassView, checkin: CheckinView, person: PersonView,
};

/** Tells the service worker which app files this page loaded, so they work offline too. */
function keepLoadedFiles() {
  navigator.serviceWorker?.ready.then((registration) => {
    const urls = [
      ...performance.getEntriesByType("resource").map((entry) => entry.name),
      ...Array.from(document.scripts, (script) => script.src),
      ...Array.from(document.querySelectorAll<HTMLLinkElement>("link[rel=stylesheet]"), (link) => link.href),
    ].filter(Boolean);
    registration.active?.postMessage({ type: "cache-urls", urls });
  }).catch(() => undefined);
}

function savedAgo(iso: string) {
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${hours} h ago` : `${Math.round(hours / 24)} d ago`;
}

function indiaNow() {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
  return { today: `${part("year")}-${part("month")}-${part("day")}`, nowTime: time };
}

type Section = "discover" | "plans" | "host" | "profile";

/** The header tab a screen belongs to. An event page belongs to whichever tab you opened it from. */
function sectionOf(view: View): Section | null {
  if (view === "discover") return "discover";
  if (["plans", "room", "pass", "reviews"].includes(view)) return "plans";
  if (["host", "create", "checkin"].includes(view)) return "host";
  if (view === "profile") return "profile";
  return null;
}

type Props = { initialView?: View; initialId?: string; initialFeed?: FeedPage | null };

export default function LiveApp({ initialView = "discover", initialId = "", initialFeed = null }: Props) {
  const [route, setRoute] = useState<Route>({ view: initialView, id: initialId });
  const [section, setSection] = useState<Section>(sectionOf(initialView) ?? "discover");
  const [returnTo, setReturnTo] = useState<Route | null>(null);
  const [inviteJoin, setInviteJoin] = useState(false);
  const [state, setState] = useState<State>(emptyState);
  const [profile, setProfile] = useState<Profile | null>(null);
  // Follow the screen's tab; an event page keeps the tab it was opened from (Discover for a shared link).
  // A host's own room and feedback belong with their hosting.
  const theirs = ["room", "reviews"].includes(route.view) && Boolean(profile) && state.events.some((e) => e.id === route.id && e.host === profile?.id);
  const routeSection = theirs ? "host" : sectionOf(route.view);
  if (routeSection && routeSection !== section) setSection(routeSection);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [eventLoading, setEventLoading] = useState(Boolean(initialId));
  const [notice, setNoticeText] = useState("");
  const [noticeTone, setNoticeTone] = useState<"info" | "error">("info");
  const feed = useFeed(initialFeed, route.view === "discover");
  // null until the first look; signed-out people browse on the landing page instead of Discover.
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [theme, toggleTheme] = useLiveTheme();
  // When showing the copy saved on this phone (no connection): when it was saved.
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [online, setOnline] = useState(true);
  const stateRef = useRef(state);
  stateRef.current = state;
  const reloadVersion = useRef(0);

  const setNotice = useCallback((text: string) => { setNoticeText(text); setNoticeTone("info"); }, []);
  const showError = useCallback((error: unknown) => { setNoticeText((error as Error)?.message || String(error)); setNoticeTone("error"); }, []);

  const clearPrivateData = useCallback(() => {
    reloadVersion.current++;
    setState(emptyState);
    setProfile(null);
    clearOfflineData();
  }, []);

  const reload = useCallback(async () => {
    const version = ++reloadVersion.current;
    try {
      const { data: { session } } = await liveAuth().auth.getSession();
      // Offline, an expired sign-in can't be refreshed and looks signed out: use the saved copy.
      if (!session && navigator.onLine === false) throw new TypeError("offline");
      if (version === reloadVersion.current) setSignedIn(Boolean(session));
      // Signed-out visitors have no private data, so they make no private request at all.
      const [nextState, nextProfile] = session ? await Promise.all([
        liveRequest<State>("/state"),
        liveRequest<Profile>("/users/me"),
      ]) : [emptyState, null];
      // Ignore a slower, older reload that finishes after a newer one (e.g. after sign-out).
      if (version !== reloadVersion.current) return;
      // Fill in any list a response leaves out (e.g. from an older server during a deploy).
      const fresh = { ...emptyState, ...nextState };
      setState(fresh);
      setProfile(nextProfile);
      setSavedAt(null);
      if (nextProfile) saveSnapshot(fresh, nextProfile, indiaNow().today); else clearOfflineData();
    } catch (error) {
      if (!isNetworkError(error)) throw error;
      // No connection: show what is saved on this phone instead of an error.
      const snapshot = loadSnapshot(indiaNow().today);
      if (version !== reloadVersion.current || !snapshot) return;
      setState({ ...emptyState, events: snapshot.events, requests: snapshot.requests });
      setProfile(snapshot.profile);
      setSavedAt(snapshot.savedAt);
    }
  }, []);

  // Check-ins made at the door without signal are sent once the phone is back online.
  const syncCheckIns = useCallback(async () => {
    const queue = queuedCheckIns();
    if (!queue.length || navigator.onLine === false) return;
    const done: string[] = [];
    const alreadyUsed: string[] = [];
    const refused: string[] = [];
    for (const item of queue) {
      try {
        await livePost("/organizer/check-in", { eventId: item.eventId, requestId: item.requestId });
        done.push(item.requestId);
      } catch (error) {
        if (isNetworkError(error)) break;
        done.push(item.requestId);
        if (/already used/i.test((error as Error).message)) alreadyUsed.push(item.requestId);
        else refused.push(item.requestId);
      }
    }
    dropQueued(done);
    if (!done.length) return;
    const names = (ids: string[]) => ids.map((id) => stateRef.current.requests.find((r) => r.id === id)?.guestName || "A guest").join(", ");
    await reload().catch(() => undefined);
    const synced = done.length - alreadyUsed.length - refused.length;
    const problems = [
      alreadyUsed.length && `Already checked in before: ${names(alreadyUsed)}.`,
      refused.length && `Couldn't be recorded (check-in may have closed): ${names(refused)}.`,
    ].filter(Boolean).join(" ");
    const summary = synced ? `Synced ${synced} door check-in${synced === 1 ? "" : "s"} made offline.` : "";
    if (problems) showError(new Error(`${summary} ${problems}`.trim())); else setNotice(summary);
  }, [reload, setNotice, showError]);

  // First load: read the URL, load data, and follow browser navigation, tab focus and sign-in changes.
  useEffect(() => {
    const readJoin = () => setInviteJoin(new URLSearchParams(window.location.search).get("join") === "1");
    setRoute(currentRoute());
    readJoin();
    const next = new URLSearchParams(window.location.search).get("next");
    if (window.location.pathname.replace(/\/+$/, "") === "/signin" && next) {
      try {
        const url = new URL(next, window.location.origin);
        if (url.origin === window.location.origin) setReturnTo(routeFromUrl(url));
      } catch { /* Ignore invalid return paths. */ }
    }
    const emailResult = EMAIL_RESULTS[new URLSearchParams(window.location.search).get("email") || ""];
    if (emailResult) {
      if (emailResult.error) showError(new Error(emailResult.text)); else setNotice(emailResult.text);
      const url = new URL(window.location.href);
      url.searchParams.delete("email");
      window.history.replaceState(null, "", url);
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
          if (authEvent === "SIGNED_OUT") dropUnfinished(window.sessionStorage);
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
  }, [reload, clearPrivateData, showError, setNotice]);

  // Follow the connection: back online, refresh and send any check-ins made offline.
  useEffect(() => {
    let pending = 0;
    const update = () => {
      setOnline(navigator.onLine);
      // The "online" event can arrive a moment before requests get through.
      if (navigator.onLine) pending = window.setTimeout(() => reload().then(syncCheckIns).catch(() => undefined), 1000);
    };
    setOnline(navigator.onLine);
    syncCheckIns().catch(() => undefined);
    // Keep trying queued door check-ins until they are all sent (does nothing when there are none).
    const retry = window.setInterval(() => syncCheckIns().catch(() => undefined), 20_000);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.clearTimeout(pending);
      window.clearInterval(retry);
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, [reload, syncCheckIns]);

  // The service worker keeps the app's files on the phone so it opens offline (production only:
  // in development it would serve stale code while editing).
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").then(() => keepLoadedFiles()).catch(() => undefined);
  }, []);

  // On days a pass or the door scanner may be needed offline, load those screens now so their code is kept.
  const needsPass = state.requests.some((r) => r.user === profile?.id && r.status === "approved");
  const hostsSoon = state.events.some((e) => e.host === profile?.id && e.status !== "cancelled" && e.date >= indiaNow().today);
  useEffect(() => {
    const screens = [needsPass && import("./views/PassView"), hostsSoon && import("./views/CheckinView")].filter(Boolean);
    if (screens.length) Promise.all(screens).then(() => keepLoadedFiles()).catch(() => undefined);
  }, [needsPass, hostsSoon]);

  // Signed out, Discover is the landing page. Old /events links end up there.
  const leaving = signedIn === false && route.view === "discover";
  useEffect(() => { if (leaving) window.location.replace(PUBLIC_BROWSE); }, [leaving]);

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

  // Whether the visitor has moved on since this page loaded (see linkTo).
  const moved = useRef(false);
  const go: LiveContextValue["go"] = (view, id = route.id, next = "", keepNotice = false) => {
    moved.current = true;
    setRoute({ view, id });
    if (!keepNotice) setNotice("");
    const path = pathFor(view, id);
    window.history.pushState(null, "", next ? `${path}?next=${encodeURIComponent(next)}` : path);
    setInviteJoin(false);
    window.scrollTo(0, 0);
    window.requestAnimationFrame(() => document.getElementById("main-content")?.focus({ preventScroll: true }));
  };

  const linkTo: LiveContextValue["linkTo"] = (view, id = "") => view === "discover" && signedIn === false ? {
    href: PUBLIC_BROWSE,
    onClick: (e) => {
      // Straight from the landing page: go back to it, with its filters and place on the page as they were.
      if (moved.current || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      try { const from = new URL(document.referrer); if (from.origin !== window.location.origin || from.pathname !== "/") return; } catch { return; }
      e.preventDefault();
      window.history.back();
    },
  } : ({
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

  // Countdowns and "started" follow the clock while the page stays open.
  const [, tick] = useState(0);
  useEffect(() => { const timer = window.setInterval(() => tick((n) => n + 1), 30_000); return () => window.clearInterval(timer); }, []);
  const { today, nowTime } = indiaNow();
  const userId = profile?.id || "";
  const event = state.events.find((e) => e.id === route.id) || feed.feed.find((e) => e.id === route.id);
  const mine = state.requests.find((r) => r.eventId === route.id && r.user === userId);
  const isHost = !!event && event.host === userId;
  const hasRoom = event?.status !== "cancelled" && (isHost || mine?.status === "approved");

  // The first page of the feed may arrive with the HTML, so Discover can show before private data loads.
  if (leaving || (!ready && !(route.view === "discover" && feed.feedLoaded))) return (
    <div className="live-shell" data-theme={theme}>
      <header className="live-header"><Wordmark /></header>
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
    state, setState, profile, userId, signedIn, reload, clearPrivateData,
    busy, setBusy, run, setNotice, showError,
    today, nowTime,
    event, eventLoading, mine, isHost, hasRoom, section,
    ...feed,
  };
  const Screen = screens[route.view];
  const accountLabel = !profile ? "Sign in" : profileIsComplete(profile) ? profile.name.split(" ")[0] : "Account";

  return (
    <LiveContext.Provider value={value}>
      <div className="live-shell" data-theme={theme}>
        <button className="live-skip" onClick={() => document.getElementById("main-content")?.focus()}>Skip to content</button>
        <header className="live-header">
          <a className="live-home" {...(signedIn === false ? { href: "/" } : linkTo("discover"))}><Wordmark /></a>
          {/* Signed out there is nothing to navigate to: just the logo and a way in. */}
          {signedIn !== false && <nav aria-label="Main navigation">
            <a aria-current={section === "discover" ? "page" : undefined} {...linkTo("discover")}><Icon name="search" size={22} /><span>Discover</span></a>
            <a aria-current={section === "plans" ? "page" : undefined} {...linkTo("plans")}><Icon name="ticket" size={22} /><span>My gatherings</span></a>
            <a aria-current={section === "host" ? "page" : undefined} {...linkTo("host")}><Icon name="plus" size={22} /><span>Host</span></a>
            <a aria-current={section === "profile" ? "page" : undefined} {...linkTo("profile")}><Icon name="user" size={22} /><span>{accountLabel}</span></a>
          </nav>}
          <div className="live-header-tools">
            {signedIn === false && route.view !== "profile" && <a className="live-signin" {...linkTo("profile")}>Sign in</a>}
            {profile && <NotificationBell />}
            <button className="live-theme-toggle" aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`} onClick={toggleTheme}><ThemeIcon theme={theme} /></button>
          </div>
        </header>
        <main id="main-content" className="live-app" tabIndex={-1} aria-busy={busy || undefined}>
          {(!online || savedAt) && <p className="live-offline" role="status">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 8.5a15 15 0 0 1 20 0M5.5 12a10 10 0 0 1 13 0M9 15.5a5 5 0 0 1 6 0M12 19h.01M3 3l18 18" /></svg>
            {savedAt ? `You're offline. Showing what's saved on this phone, updated ${savedAgo(savedAt)}.` : "You're offline. Some things won't load until you're back online."}
          </p>}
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

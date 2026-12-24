"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import jsQR from "jsqr";
import type { DemoProfile } from "@/types/auth";
import type { Event, Message, Review, State } from "@/types/domain";
import { liveAuth, livePost, liveRequest } from "@/lib/api/live";
import { eventHasStarted, profileIsComplete, requestStatusText } from "@/lib/live-flow";
import { dateLabel, timeLabel } from "@/components/layout/formatters";
import Art from "@/components/layout/Art";
import { LIVE_CATEGORIES, browseCategory } from "@/lib/live-categories";

const emptyState: State = { events: [], requests: [], messages: [], reviews: [], reports: [] };
type View = "discover" | "event" | "plans" | "host" | "create" | "room" | "pass" | "checkin" | "reviews" | "profile";
type MessagePage = { items: Message[]; nextCursor: string | null };

function mergeMessages(current: Message[], incoming: Message[]) {
  return [...new Map([...current, ...incoming].map((message) => [message.id, message])).values()]
    .sort((a, b) => (a.createdAt || "").localeCompare(b.createdAt || "") || a.id.localeCompare(b.id));
}

function pathFor(view: View, id = "") {
  if (view === "discover") return "/events";
  if (view === "create") return "/create";
  if (view === "profile") return "/signin";
  if (view === "event") return `/r/${encodeURIComponent(id)}`;
  return `/#${new URLSearchParams({ view, event: id })}`;
}

function routeFromPath(pathname: string): { view: View; id: string } | null {
  pathname = pathname.replace(/\/+$/, "") || "/";
  if (pathname === "/events" || pathname === "/") return { view: "discover", id: "" };
  if (pathname === "/create") return { view: "create", id: "" };
  if (pathname === "/signin") return { view: "profile", id: "" };
  const invite = pathname.match(/^\/r\/([^/]+)\/?$/);
  if (invite) return { view: "event", id: decodeURIComponent(invite[1]) };
  return null;
}

function initialRoute(): { view: View; id: string } {
  if (typeof window === "undefined") return { view: "discover", id: "" };
  if (window.location.hash.startsWith("#view=")) {
    const params = new URLSearchParams(window.location.hash.slice(1));
    const view = params.get("view") || "discover";
    return {
    view: (["discover", "event", "plans", "host", "create", "room", "pass", "checkin", "reviews", "profile"]
      .includes(view) ? view : "discover") as View,
    id: params.get("event") || "",
    };
  }
  return routeFromPath(window.location.pathname) || { view: "discover", id: "" };
}

export default function LiveApp({ initialView = "discover", initialId = "" }: { initialView?: View; initialId?: string }) {
  const [route, setRoute] = useState<{ view: View; id: string }>({ view: initialView, id: initialId });
  const [returnTo, setReturnTo] = useState<{ view: View; id: string } | null>(null);
  const [state, setState] = useState<State>(emptyState);
  const [profile, setProfile] = useState<DemoProfile | null>(null);
  const [hostApplication, setHostApplication] = useState<{ status: string } | null>(null);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState("");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All gatherings");
  const [dateFilter, setDateFilter] = useState("any");
  const [eventLoading, setEventLoading] = useState(Boolean(initialId));
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [inviteJoin, setInviteJoin] = useState(false);
  const [createStep, setCreateStep] = useState(0);
  const [createDraft, setCreateDraft] = useState<Record<string, FormDataEntryValue>>({});
  const createFormRef = useRef<HTMLFormElement>(null);
  const [quota, setQuota] = useState<{ totalCapacity: number; totalTaken: number; availableSpots: number } | null>(null);
  const [passQr, setPassQr] = useState("");
  const [reviews, setReviews] = useState<Review[]>([]);
  const [roomMessages, setRoomMessages] = useState<Message[]>([]);
  const [roomCursor, setRoomCursor] = useState<string | null>(null);
  const [camera, setCamera] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const frameRef = useRef(0);
  const reloadVersion = useRef(0);

  const clearPrivateData = useCallback(() => {
    reloadVersion.current++;
    setState(emptyState);
    setProfile(null);
    setHostApplication(null);
    setRoomMessages([]);
    setRoomCursor(null);
    setReviews([]);
    setPassQr("");
    setQuota(null);
    setCamera(false);
  }, []);

  const reload = useCallback(async () => {
    const version = ++reloadVersion.current;
    const client = liveAuth();
    const { data: { session } } = await client.auth.getSession();
    const [nextState, nextProfile, nextApplication] = await Promise.all([
      liveRequest<State>("/state"),
      session ? liveRequest<DemoProfile>("/users/me") : Promise.resolve(null),
      session ? liveRequest<{ status: string } | null>("/host/application") : Promise.resolve(null),
    ]);
    if (version === reloadVersion.current) {
      setState(nextState);
      setProfile(nextProfile);
      setHostApplication(nextApplication);
    }
  }, []);

  useEffect(() => {
    setRoute(initialRoute());
    setInviteJoin(new URLSearchParams(window.location.search).get("join") === "1");
    const next = new URLSearchParams(window.location.search).get("next");
    if (window.location.pathname.replace(/\/+$/, "") === "/signin" && next) {
      try {
        const url = new URL(next, window.location.origin);
        if (url.origin === window.location.origin) setReturnTo(routeFromPath(url.pathname));
      } catch { /* Ignore invalid return paths. */ }
    }
    const savedTheme = window.localStorage.getItem("mehfil-theme");
    setTheme(savedTheme === "dark" || savedTheme === "light" ? savedTheme
      : window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    reload().catch((error) => setNotice((error as Error).message)).finally(() => setReady(true));
    const onRoute = () => { setRoute(initialRoute()); setInviteJoin(new URLSearchParams(window.location.search).get("join") === "1"); };
    const onVisible = () => {
      if (document.visibilityState === "visible") reload().catch((error) => setNotice((error as Error).message));
    };
    let unsubscribe = () => {};
    try {
      const { data: { subscription } } = liveAuth().auth.onAuthStateChange((event) => {
        if (event === "SIGNED_OUT" || event === "SIGNED_IN") {
          clearPrivateData();
          window.setTimeout(() => reload().catch((error) => setNotice((error as Error).message)), 0);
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
  }, [reload, clearPrivateData]);

  const go = (view: View, id = route.id, next = "") => {
    setRoute({ view, id });
    if (view !== "create") { setCreateStep(0); setCreateDraft({}); }
    const path = pathFor(view, id);
    window.history.pushState(null, "", next ? `${path}?next=${encodeURIComponent(next)}` : path);
    setInviteJoin(false);
    window.scrollTo(0, 0);
    window.requestAnimationFrame(() => document.getElementById("main-content")?.focus({ preventScroll: true }));
  };

  const goThroughProfile = (view: View, id = route.id) => {
    setReturnTo({ view, id });
    go("profile", id, pathFor(view, id));
  };

  const run = async <T,>(operation: () => Promise<T>, message: string | ((result: T) => string)) => {
    setBusy(true);
    setNotice("");
    try {
      const result = await operation();
      const successMessage = typeof message === "function" ? message(result) : message;
      try {
        await reload();
        setNotice(successMessage);
      } catch {
        setNotice(`${successMessage} The latest information could not be loaded. Use Refresh to try again.`);
      }
      return true;
    } catch (error) {
      setNotice((error as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const event = state.events.find((e) => e.id === route.id);
  const userId = profile?.id || "";
  const mine = state.requests.find((r) => r.eventId === route.id && r.user === userId);
  const isHost = !!event && event.host === userId;
  const hasRoom = event?.status !== "cancelled" && (isHost || mine?.status === "approved");
  const myEvents = state.events.filter((e) => e.host === userId);
  const myRequests = state.requests.filter((r) => r.user === userId);
  const todayParts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const todayPart = (type: string) => todayParts.find((part) => part.type === type)!.value;
  const today = `${todayPart("year")}-${todayPart("month")}-${todayPart("day")}`;
  const nowTime = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(new Date());
  const discover = state.events.filter((item) => item.status !== "cancelled" &&
    !eventHasStarted(item.date, item.time, today, nowTime) &&
    (category === "All gatherings" || browseCategory(item.category) === category) &&
    (dateFilter === "any" || (dateFilter === "today" && item.date === today) ||
      (dateFilter === "week" && item.date <= new Date(Date.parse(`${today}T00:00:00Z`) + 7 * 86400000).toISOString().slice(0, 10))) &&
    (!search || `${item.title} ${item.description} ${item.area} ${item.city}`.toLowerCase().includes(search.toLowerCase())));


  const advanceCreate = () => {
    const form = createFormRef.current;
    if (!form) return;
    const fields = form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(`[data-create-step="${createStep}"] input, [data-create-step="${createStep}"] textarea, [data-create-step="${createStep}"] select`);
    for (const field of fields) if (!field.reportValidity()) return;
    const data = Object.fromEntries(new FormData(form));
    if (createStep === 1 && String(data.end) <= String(data.time)) {
      setNotice("End time must be after the start time.");
      return;
    }
    setNotice("");
    setCreateDraft(data);
    setCreateStep((step) => Math.min(step + 1, 2));
  };

  useEffect(() => {
    if (!inviteJoin || route.view !== "event" || !event) return;
    const frame = window.requestAnimationFrame(() => {
      const target = document.querySelector<HTMLTextAreaElement>("#join-form textarea")
        || document.querySelector<HTMLElement>(".live-invite-action");
      target?.scrollIntoView({ block: "center", behavior: "smooth" });
      target?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [inviteJoin, route.view, event?.id, profile?.id]);

  useEffect(() => {
    if (!ready || !route.id || !["event", "room", "pass", "reviews", "checkin"].includes(route.view)) return;
    let active = true;
    setEventLoading(true);
    liveRequest<Event>(`/events/${encodeURIComponent(route.id)}`)
      .then((detail) => {
        if (!active) return;
        setState((current) => ({
          ...current,
          events: [...current.events.filter((item) => item.id !== detail.id), detail],
        }));
      })
      .catch((error) => { if (active && !state.events.some((item) => item.id === route.id)) setNotice((error as Error).message); })
      .finally(() => { if (active) setEventLoading(false); });
    return () => { active = false; };
  }, [ready, route.id, route.view, profile?.id]);

  useEffect(() => {
    if (route.view !== "room" || !route.id || !hasRoom) {
      setRoomMessages([]);
      setRoomCursor(null);
      return;
    }
    let active = true;
    setRoomMessages([]);
    setRoomCursor(null);
    const refresh = async () => {
      try {
        const page = await liveRequest<MessagePage>(`/events/${encodeURIComponent(route.id)}/messages`);
        if (!active) return;
        setRoomMessages((previous) => mergeMessages(previous, page.items));
        setRoomCursor((previous) => previous || page.nextCursor);
      } catch (error) {
        if (active) setNotice((error as Error).message);
      }
    };
    refresh();
    const timer = window.setInterval(refresh, 15000);
    return () => { active = false; window.clearInterval(timer); };
  }, [route.view, route.id, hasRoom]);

  const loadOlderMessages = async () => {
    if (!roomCursor || !event) return;
    try {
      const params = new URLSearchParams({ before: roomCursor });
      const page = await liveRequest<MessagePage>(`/events/${encodeURIComponent(event.id)}/messages?${params}`);
      setRoomMessages((previous) => mergeMessages(previous, page.items));
      setRoomCursor(page.nextCursor);
    } catch (error) { setNotice((error as Error).message); }
  };

  useEffect(() => {
    if (!route.id || !event) { setQuota(null); return; }
    liveRequest<typeof quota>(`/events/${encodeURIComponent(route.id)}/quota`)
      .then(setQuota).catch(() => setQuota(null));
  }, [route.id, event?.id, state.requests.length]);

  useEffect(() => {
    setPassQr("");
    if (mine?.status !== "approved" || !mine.token) return;
    QRCode.toDataURL(mine.token, { width: 240, margin: 1 }).then(setPassQr)
      .catch(() => setNotice("Could not draw the QR code. Use the entry code."));
  }, [mine?.token, mine?.status]);

  useEffect(() => {
    if (route.view !== "reviews" || !route.id || !profile) return;
    liveRequest<Review[]>(`/events/${encodeURIComponent(route.id)}/reviews`)
      .then(setReviews).catch((error) => setNotice((error as Error).message));
  }, [route.view, route.id, profile?.id]);

  useEffect(() => {
    if (!camera || !event || !isHost) return;
    let stopped = false;
    const start = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (stopped) { stream.getTracks().forEach((track) => track.stop()); return; }
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d");
        const tick = () => {
          if (stopped) return;
          if (video.readyState === 4 && context) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            context.drawImage(video, 0, 0);
            const image = context.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(image.data, image.width, image.height);
            if (code) {
              setCamera(false);
              run(() => livePost("/organizer/check-in", { eventId: event.id, qrToken: code.data }), "Guest checked in.");
              return;
            }
          }
          frameRef.current = requestAnimationFrame(tick);
        };
        tick();
      } catch {
        setCamera(false);
        setNotice("Camera unavailable. Enter the guest's code instead.");
      }
    };
    start();
    return () => {
      stopped = true;
      cancelAnimationFrame(frameRef.current);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, [camera, event?.id, isHost]);

  const sendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNotice("");
    try {
      if (!/^\d{10}$/.test(phone)) throw new Error("Enter a 10-digit Indian phone number.");
      const { error } = await liveAuth().auth.signInWithOtp({ phone: `+91${phone}` });
      if (error) throw error;
      setOtpSent(true);
      setNotice("Check your phone for the sign-in code.");
    } catch (error) { setNotice((error as Error).message); }
    finally { setBusy(false); }
  };

  const verifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNotice("");
    try {
      const { error } = await liveAuth().auth.verifyOtp({ phone: `+91${phone}`, token: otp, type: "sms" });
      if (error) throw error;
      await reload();
      const signedInProfile = await liveRequest<DemoProfile>("/users/me");
      setOtpSent(false);
      setOtp("");
      if (returnTo && profileIsComplete(signedInProfile)) {
        go(returnTo.view, returnTo.id);
        setReturnTo(null);
        setNotice("Signed in. You can continue where you left off.");
      } else {
        setNotice(profileIsComplete(signedInProfile)
          ? "Signed in. Your gatherings are ready."
          : "Signed in. Add your name, email, and date of birth to continue.");
      }
    } catch (error) { setNotice((error as Error).message); }
    finally { setBusy(false); }
  };

  if (!ready) return <main className="live-app"><p>Loading gatherings…</p></main>;

  return (
    <div className="live-shell" data-theme={theme}>
      <button className="live-skip" onClick={() => document.getElementById("main-content")?.focus()}>Skip to content</button>
      <header className="live-header">
        <button className="wordmark" onClick={() => go("discover")}>mehfil<span className="flower-glyph">✳</span></button>
        <nav aria-label="Main navigation">
          <button aria-current={route.view === "discover" || route.view === "event" ? "page" : undefined} onClick={() => go("discover")}>Discover</button>
          <button aria-current={route.view === "plans" || ["room", "pass", "reviews"].includes(route.view) ? "page" : undefined} onClick={() => go("plans")}>My gatherings</button>
          <button aria-current={["host", "create", "checkin"].includes(route.view) ? "page" : undefined} onClick={() => go("create", "")}>Host a meetup</button>
          <button aria-current={route.view === "profile" ? "page" : undefined} onClick={() => go("profile")}>{profile ? profile.name : "Sign in"}</button>
          <button aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`} onClick={() => { const next = theme === "dark" ? "light" : "dark"; setTheme(next); window.localStorage.setItem("mehfil-theme", next); }}>{theme === "dark" ? "☀" : "☾"}</button>
        </nav>
      </header>
      <main id="main-content" className="live-app" tabIndex={-1}>
        {notice && <div className="live-notice" role="status"><p>{notice}</p><button onClick={() => setNotice("")} aria-label="Dismiss message">×</button></div>}
        <div className="live-toolbar"><span>{profile ? `Welcome, ${profile.name}` : "Find a gathering and join in"}</span><button disabled={busy} onClick={() => reload().then(() => setNotice("Gatherings refreshed.")).catch((error) => setNotice((error as Error).message))}>Refresh</button></div>

        {route.view === "discover" && <>
          <section className="page-heading live-discovery-heading"><div><p className="eyebrow">MEHFIL</p><h1>Find your next gathering.</h1><p>Meet people nearby through small, free gatherings.</p></div><button className="primary" onClick={() => go("create", "")}>Host a meetup →</button></section>
          <div className="live-filters">
            <label>Search gatherings <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Games, music, a city or neighbourhood…" /></label>
            <label>When <select value={dateFilter} onChange={(e) => setDateFilter(e.target.value)}><option value="any">Any upcoming day</option><option value="today">Today</option><option value="week">Next 7 days</option></select></label>
          </div>
          <div className="live-category-list" role="group" aria-label="Filter by category">
            {["All gatherings", ...LIVE_CATEGORIES].map((name) => <button key={name} type="button" aria-pressed={category === name} onClick={() => setCategory(name)}>{name}</button>)}
          </div>
          <p className="live-results">{discover.length} upcoming {discover.length === 1 ? "gathering" : "gatherings"}</p>
          <div className="live-grid">
            {discover.map((item) => <button className="live-event-card" key={item.id} onClick={() => go("event", item.id)}>
              <Art kind={item.symbol} event={item} />
              <span className="eyebrow">{item.category} · {item.city}</span>
              <strong>{item.title}</strong>
              <span>{dateLabel(item.date)} · {timeLabel(item.time)} IST · {item.area}</span>
              <span className="live-card-action">See gathering →</span>
            </button>)}
          </div>
          {!discover.length && <div className="live-empty"><h2>No gatherings match yet.</h2><p>Try another search, category, or day. You can also host the first one.</p><button className="secondary" onClick={() => { setSearch(""); setCategory("All gatherings"); setDateFilter("any"); }}>Clear filters</button><button className="primary" onClick={() => go("create", "")}>Host a meetup</button></div>}
        </>}

        {route.view === "profile" && <section className="live-panel">
          <h1>{profile ? "Your profile" : "Sign in"}</h1>
          {returnTo && <p className="live-next-step">Next: {returnTo.view === "host" ? "continue to Host studio" : returnTo.view === "create" ? "host a meetup" : returnTo.view === "plans" ? "see your gatherings" : "return to your gathering"}.</p>}
          {!profile ? <>
            <p>Use your mobile number to sign in. A real one-time code will be sent by the configured provider.</p>
            <form onSubmit={sendOtp}><label>Mobile number <input inputMode="numeric" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} required /></label><button className="primary" disabled={busy}>Send code</button></form>
            {otpSent && <form onSubmit={verifyOtp}><label>One-time code <input inputMode="numeric" autoComplete="one-time-code" value={otp} onChange={(e) => setOtp(e.target.value)} required /></label><button className="primary" disabled={busy}>Verify and sign in</button></form>}
          </> : <>
            <p>{profile.phone} · {profile.hostVerified ? "Approved host" : "Guest account"}</p>
            {returnTo && profileIsComplete(profile) && <button className="primary" onClick={() => { go(returnTo.view, returnTo.id); setReturnTo(null); }}>Continue</button>}
            <form key={profile.id} onSubmit={(e) => { e.preventDefault(); const form = new FormData(e.currentTarget); run(() => liveRequest("/users/me", { method: "PATCH", body: JSON.stringify(Object.fromEntries(form)) }), "Profile saved.").then((saved) => { if (saved && returnTo) { go(returnTo.view, returnTo.id); setReturnTo(null); } }); }}>
              <label>Name <input name="name" defaultValue={profile.name === "New member" ? "" : profile.name} required maxLength={80} /></label>
              <label>Email <input name="email" type="email" defaultValue={profile.email} required maxLength={160} /></label>
              <label>Date of birth <input name="dob" type="date" defaultValue={profile.dob || ""} required /></label>
              <button className="primary" disabled={busy}>Save profile</button>
            </form>
            <button className="secondary" disabled={busy} onClick={() => run(async () => { const { error } = await liveAuth().auth.signOut(); if (error) throw error; clearPrivateData(); setReturnTo(null); go("discover", ""); }, "Signed out.")}>Sign out</button>
          </>}
        </section>}

        {route.view === "event" && (event ? <section className="live-panel">
          <button className="back" onClick={() => go("discover")}>← All gatherings</button>
          <div className="live-event-hero"><Art kind={event.symbol} event={event} /></div>
          <p className="eyebrow">{event.category} · {event.area}, {event.city}</p>
          <h1>{event.title}</h1>
          <p>{dateLabel(event.date)} · {timeLabel(event.time)}–{timeLabel(event.end)} IST{event.status === "cancelled" ? " · Cancelled" : ""}</p>
          <p>{event.description}</p>
          <p><strong>House rules:</strong> {event.rules}</p>
          <p><strong>Address:</strong> {event.address}</p>
          {quota && <p>{quota.availableSpots} of {quota.totalCapacity} guest places available.</p>}
          <button className="secondary" onClick={() => {
            const shareUrl = `${window.location.origin}/r/${encodeURIComponent(event.id)}?join=1`;
            if (!navigator.clipboard?.writeText) { setNotice(`Share this link: ${shareUrl}`); return; }
            navigator.clipboard.writeText(shareUrl)
              .then(() => setNotice("Gathering link copied."))
              .catch(() => setNotice("Could not copy the link. You can share this page from your browser."));
          }}>Copy gathering link</button>
          {inviteJoin && <p className="live-next-step">You were invited to this meetup. Sign in or request a place below to join.</p>}
          {event.status === "cancelled" ? <p>This gathering was cancelled by the host.</p>
            : isHost ? <button className="primary" onClick={() => go("host", event.id)}>Manage guest list</button>
            : mine && mine.status !== "cancelled" ? <>
              <p className="live-next-step"><strong>Your status:</strong> {eventHasStarted(event.date, event.time, today, nowTime) && ["pending", "waitlisted"].includes(mine.status) ? "Place was not confirmed" : requestStatusText(mine)}.</p>
              {(["pending", "waitlisted"].includes(mine.status) && eventHasStarted(event.date, event.time, today, nowTime))
                ? <p>This gathering has started and your place was not confirmed.</p>
                : mine.status === "pending" ? <p>The host will review your introduction. Check My gatherings for an update.</p>
                : mine.status === "waitlisted" ? <p>If a place opens, your status will update automatically.</p> : null}
              {["declined", "removed"].includes(mine.status) && <p>This request is closed. You can discover another gathering.</p>}
              {mine.status === "approved" && <><button className="primary" onClick={() => go("room", event.id)}>Open room</button><button className="secondary" onClick={() => go("pass", event.id)}>Entry pass</button></>}
              {["approved", "pending", "waitlisted"].includes(mine.status) && !mine.checkedIn && !eventHasStarted(event.date, event.time, today, nowTime) && <button className="secondary" disabled={busy} onClick={() => run(() => livePost(`/events/${event.id}/cancel`, {}), "Request cancelled.")}>Cancel request</button>}
            </> : eventHasStarted(event.date, event.time, today, nowTime) ? <p>This gathering has started. New requests are closed.</p>
            : profile && !profileIsComplete(profile) ? <div className="live-next-step"><p>Complete your profile before requesting a place.</p><button className="primary live-invite-action" onClick={() => goThroughProfile("event", event.id)}>Complete profile</button></div>
            : profile ? <form id="join-form" onSubmit={(e) => { e.preventDefault(); const note = String(new FormData(e.currentTarget).get("note")); run(
              () => livePost<{ status: string }>(`/events/${event.id}/rsvp`, { note }),
              (result) => result.status === "approved" ? "Your place is confirmed." : result.status === "waitlisted" ? "You are on the waitlist." : "Your request is waiting for the host.",
            ); }}>
              <label>Introduction to the host <textarea name="note" maxLength={1000} required defaultValue="I would love to join." /></label>
              <button className="primary" disabled={busy}>{event.joinMode === "approval" ? "Request a place" : "Reserve a place"}</button>
            </form> : <button className="primary live-invite-action" onClick={() => goThroughProfile("event", event.id)}>Sign in to join</button>}
          {profile && <details className="live-report"><summary>Report a safety concern</summary><p>Your report is stored privately for the team to review. For immediate danger, contact local emergency services.</p><form onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; const reason = String(new FormData(form).get("reason")); run(() => livePost(`/events/${event.id}/reports`, { reason }), "Report submitted.").then((saved) => { if (saved) form.reset(); }); }}><label>What happened? <textarea name="reason" maxLength={2000} required /></label><button className="secondary" disabled={busy}>Submit report</button></form></details>}
        </section> : eventLoading ? <p>Loading gathering…</p> : <div className="live-empty"><h1>Gathering not found.</h1><button className="secondary" onClick={() => go("discover", "")}>Browse gatherings</button></div>)}

        {route.view === "plans" && <section className="live-panel"><h1>My gatherings</h1>
          {!profile && <><p>Sign in to see your requests, confirmed places, and entry passes.</p><button className="primary" onClick={() => goThroughProfile("plans", "")}>Sign in</button></>}
          {myRequests
            .map((request) => ({ request, item: state.events.find((e) => e.id === request.eventId) }))
            .filter((entry): entry is { request: typeof myRequests[number]; item: Event } => Boolean(entry.item))
            .sort((a, b) => {
              const aPast = eventHasStarted(a.item.date, a.item.time, today, nowTime);
              const bPast = eventHasStarted(b.item.date, b.item.time, today, nowTime);
              return aPast === bPast
                ? aPast ? b.item.date.localeCompare(a.item.date) : a.item.date.localeCompare(b.item.date)
                : aPast ? 1 : -1;
            })
            .map(({ request, item }) => <div className="live-plan" key={request.id}>
              <div><span className="eyebrow">{dateLabel(item.date)} · {item.city}</span><h2>{item.title}</h2><p>{item.status === "cancelled" ? "Gathering cancelled" : eventHasStarted(item.date, item.time, today, nowTime) && ["pending", "waitlisted"].includes(request.status) ? "Place was not confirmed" : requestStatusText(request)}</p></div>
              <div className="live-plan-actions"><button className="secondary" onClick={() => go("event", item.id)}>Details</button>{request.status === "approved" && item.status !== "cancelled" && <><button className="secondary" onClick={() => go("room", item.id)}>Room</button><button className="secondary" onClick={() => go("pass", item.id)}>Pass</button></>}</div>
            </div>)}
          {profile && !myRequests.length && <div className="live-empty"><p>You have no reservations yet.</p><button className="primary" onClick={() => go("discover", "")}>Explore gatherings</button></div>}
        </section>}

        {route.view === "host" && <section className="live-panel"><h1>Host studio</h1>
          {!profile ? <><p>Apply to host a free gathering, then manage requests and check-in here.</p><button className="primary" onClick={() => goThroughProfile("host", "")}>Sign in to host</button></>
            : !profileIsComplete(profile) ? <div className="live-next-step"><p>Add your name, email, and date of birth before applying to host.</p><button className="primary" onClick={() => goThroughProfile("host", "")}>Complete profile</button></div>
            : !profile.hostVerified ? <>
              <div className="live-next-step"><p><strong>1. Apply</strong> with your gathering and venue plan. <strong>2. Our team reviews</strong> the application. <strong>3. Once approved,</strong> you can publish a free gathering.</p><p>Application status: <strong>{hostApplication?.status || "not submitted"}</strong>.</p></div>
              {hostApplication?.status === "pending" && <p>Your application is awaiting a manual review. Refresh this page to check for an update.</p>}
              {hostApplication?.status === "rejected" && <p>Your previous application was not approved. You can submit a revised plan below.</p>}
              {hostApplication?.status !== "pending" && <form onSubmit={(e) => { e.preventDefault(); const note = String(new FormData(e.currentTarget).get("note")); run(() => livePost("/host/application", { note }), "Application sent for review."); }}><label>Tell us about the gathering and venue you plan to host <textarea name="note" required maxLength={1000}/></label><button className="primary" disabled={busy}>Apply to host</button></form>}
            </>
            : <><button className="primary" onClick={() => go("create")}>Create a gathering</button>
              {myEvents.map((item) => <div className="live-host-event" key={item.id}>
                <h2>{item.title}</h2><p>{dateLabel(item.date)} · {item.area}{item.status === "cancelled" ? " · Cancelled" : ""}</p>
                <p>{state.requests.filter((r) => r.eventId === item.id && r.status === "approved").length} confirmed · {state.requests.filter((r) => r.eventId === item.id && r.status === "pending").length} awaiting review · {state.requests.filter((r) => r.eventId === item.id && r.status === "waitlisted").length} waitlisted</p>
                <button className="secondary" onClick={() => go("event", item.id)}>View event</button>
                {item.status !== "cancelled" && item.date === today && <button className="secondary" onClick={() => go("checkin", item.id)}>Door check-in</button>}
                <button className="secondary" onClick={() => go("room", item.id)}>Room</button>
                {item.status !== "cancelled" && !eventHasStarted(item.date, item.time, today, nowTime) && <button className="secondary" disabled={busy} onClick={() => { if (window.confirm("Cancel this gathering and all reservations?")) run(() => livePost(`/events/${item.id}/cancel-event`, {}), "Gathering cancelled."); }}>Cancel gathering</button>}
                <h3>Pending requests</h3>
                {state.requests.filter((r) => r.eventId === item.id && r.status === "pending").map((r) => <div className="live-row" key={r.id}><span><strong>{r.guestName || "Guest"}</strong>: {r.note}</span>{!eventHasStarted(item.date, item.time, today, nowTime) && <div><button disabled={busy} onClick={() => run(() => livePost<{ status: string }>(`/requests/${r.id}/status`, { status: "approved" }), (result) => result.status === "waitlisted" ? "The event is full; this guest joined the waitlist." : "Guest approved.")}>Approve</button><button disabled={busy} onClick={() => run(() => livePost(`/requests/${r.id}/status`, { status: "declined" }), "Request declined.")}>Decline</button></div>}</div>)}
                <h3>Confirmed guests</h3>
                {state.requests.filter((r) => r.eventId === item.id && r.status === "approved").map((r) => <div className="live-row" key={r.id}><span>{r.guestName || "Guest"}{r.checkedIn ? " · Checked in" : ""}</span>{!r.checkedIn && !eventHasStarted(item.date, item.time, today, nowTime) && <button disabled={busy} onClick={() => { if (window.confirm(`Remove ${r.guestName || "this guest"} from the gathering?`)) run(() => livePost(`/requests/${r.id}/status`, { status: "removed" }), "Guest removed. The next eligible guest was promoted."); }}>Remove</button>}</div>)}
                <p>Waitlisted: {state.requests.filter((r) => r.eventId === item.id && r.status === "waitlisted").length}</p>
              </div>)}
              {!myEvents.length && <p>Your first gathering starts here.</p>}
            </>}
        </section>}

        {route.view === "create" && <section className="live-panel"><button className="back" onClick={() => go("host")}>← Host studio</button><h1>Create a free gathering</h1>
          {!profile?.hostVerified ? <div className="live-next-step"><p>To publish a meetup, complete your profile and apply to host. We review applications before publication.</p><button className="primary" onClick={() => go("host", "")}>Continue to host application</button></div> : <>
          <ol className="live-create-progress" aria-label="Meetup creation steps">{["Meetup", "When and where", "Review"].map((name, index) => <li key={name} aria-current={createStep === index ? "step" : undefined}>{index + 1}. {name}</li>)}</ol>
          <form ref={createFormRef} onSubmit={(e) => {
            e.preventDefault();
            if (createStep !== 2) { advanceCreate(); return; }
            const form = Object.fromEntries(new FormData(e.currentTarget));
            const payload = { ...form, capacity: Number(form.capacity), priceInr: 0, host: userId,
              id: "server-generated", color: "orange", symbol: form.category === "Music" ? "record" : form.category === "Outdoors" ? "sun" : "dice",
              adultsOnly: false, joinMode: form.joinMode === "open" ? "open" : "approval" };
            let created: Event | null = null;
            run(async () => { created = await livePost<Event>("/events", payload); }, "Gathering published.")
              .then((saved) => { if (saved && created) { setCreateStep(0); go("event", created.id); } });
          }}>
            <fieldset className="live-create-step" data-create-step="0" hidden={createStep !== 0}><legend>Meetup details</legend>
              <label>Title <input name="title" required maxLength={90} /></label>
              <label>Category <select name="category">{LIVE_CATEGORIES.map((name) => <option key={name}>{name}</option>)}</select></label>
              <label>Description <textarea name="description" required maxLength={1200}/></label>
            </fieldset>
            <fieldset className="live-create-step" data-create-step="1" hidden={createStep !== 1}><legend>When and where</legend>
              <label>City <input name="city" required maxLength={80} placeholder="e.g. Bengaluru" /></label>
              <label>Neighbourhood <input name="area" required maxLength={60} /></label>
              <label>Date <input name="date" type="date" min={today} required /></label>
              <label>Start time <input name="time" type="time" required /></label>
              <label>End time <input name="end" type="time" required /></label>
              <label>Exact address <textarea name="address" required maxLength={200}/></label>
              <p>The address is shared only with approved guests on the gathering day.</p>
            </fieldset>
            <fieldset className="live-create-step" data-create-step="2" hidden={createStep !== 2}><legend>Capacity and review</legend>
              <label>Total group size, including you <input name="capacity" type="number" min={2} max={20} defaultValue={8} required /></label>
              <label>Joining <select name="joinMode"><option value="approval">Host approves</option><option value="open">Open to all</option></select></label>
              <label>House rules <textarea name="rules" required maxLength={1000}/></label>
              <div className="live-next-step"><strong>Review your meetup</strong><p>{String(createDraft.title || "Untitled")} · {String(createDraft.category || "Games")}</p><p>{String(createDraft.area || "Neighbourhood")}, {String(createDraft.city || "City")} · {String(createDraft.date || "No date")} · {String(createDraft.time || "")}–{String(createDraft.end || "")} IST</p><p>Free meetup. The exact address is shared with approved guests on the day.</p></div>
            </fieldset>
            <div className="live-create-actions">{createStep > 0 && <button type="button" className="secondary" onClick={() => setCreateStep((step) => step - 1)}>Previous step</button>}{createStep < 2 ? <button type="button" className="primary" onClick={advanceCreate}>Continue</button> : <button type="submit" className="primary" disabled={busy}>Publish gathering</button>}</div>
          </form></>}
        </section>}

        {route.view === "room" && <section className="live-panel"><button className="back" onClick={() => go("event")}>← Gathering</button>
          {!event || !hasRoom ? <p>Only the host and confirmed guests can enter this room.</p> : <><h1>{event.title} · Room</h1><p>{event.address}</p>
            {roomCursor && <button className="secondary" onClick={loadOlderMessages}>Load older messages</button>}
            <div className="live-messages">{roomMessages.map((m) => <p key={m.id}><strong>{m.user === userId ? "You" : m.senderName || (m.user === event.host ? "Host" : "Guest")}:</strong> {m.text}</p>)}</div>
            <form onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; const text = String(new FormData(form).get("text")); run(async () => {
              const message = await livePost<Message>(`/events/${event.id}/messages`, { text });
              setRoomMessages((previous) => mergeMessages(previous, [{ ...message, senderName: profile?.name || "You" }]));
            }, "Message sent.").then((saved) => { if (saved) form.reset(); }); }}><label>Message <input name="text" required maxLength={1000}/></label><button className="primary" disabled={busy}>Send</button></form>
            {mine?.status === "approved" && <button className="secondary" onClick={() => go("pass")}>Show entry pass</button>}
            {isHost && <button className="secondary" onClick={() => go("checkin")}>Door check-in</button>}
            <button className="secondary" onClick={() => go("reviews")}>Feedback</button>
          </>}
        </section>}

        {route.view === "reviews" && <section className="live-panel"><button className="back" onClick={() => go("room")}>← Room</button>
          {!event || !hasRoom ? <p>Only confirmed guests and the host can view feedback.</p> : <>
            <h1>Feedback · {event.title}</h1>
            <p>Feedback opens after the gathering day. Each person's rating stays private until both people submit.</p>
            {reviews.map((review, index) => <p className="live-row" key={`${review.from}-${review.to}-${index}`}>{review.from === userId ? "Your feedback" : "Feedback about you"}: {review.rating}/5 {review.tags.join(", ")}</p>)}
            {event.date >= today ? <p className="live-next-step">You can leave feedback after the gathering day.</p>
              : !isHost && !mine?.checkedIn ? <p className="live-next-step">Only checked-in guests can leave feedback.</p>
              : isHost && !state.requests.some((r) => r.eventId === event.id && r.checkedIn && !reviews.some((review) => review.from === userId && review.to === r.user)) ? <p>You have reviewed every checked-in guest.</p>
              : !isHost && reviews.some((review) => review.from === userId && review.to === event.host) ? <p>Your feedback has been submitted.</p>
              : <form onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; const data = new FormData(form); run(async () => {
              await livePost(`/events/${event.id}/reviews`, { to: data.get("to"), rating: Number(data.get("rating")), tags: [] });
              setReviews(await liveRequest<Review[]>(`/events/${event.id}/reviews`));
            }, "Feedback saved."); }}>
              <label>Review {isHost ? "a checked-in guest" : "your host"}
                <select name="to" required>{isHost
                  ? state.requests.filter((r) => r.eventId === event.id && r.checkedIn && !reviews.some((review) => review.from === userId && review.to === r.user)).map((r) => <option key={r.id} value={r.user}>{r.guestName || "Guest"}</option>)
                  : <option value={event.host}>Host</option>}</select>
              </label>
              <label>Rating <select name="rating" required>{[5, 4, 3, 2, 1].map((rating) => <option key={rating} value={rating}>{rating} stars</option>)}</select></label>
              <button className="primary" disabled={busy}>Submit feedback</button>
            </form>}
          </>}
        </section>}

        {route.view === "pass" && <section className="live-panel"><button className="back" onClick={() => go("room")}>← Room</button>
          {!event || mine?.status !== "approved" ? <p>No active pass is available.</p> : <><h1>Entry pass · {event.title}</h1><p>{profile?.name} · {mine.checkedIn ? "Already checked in" : "Ready for check-in"}</p>{passQr && <img src={passQr} width={240} height={240} alt="Entry QR code"/>}<p>Entry code: <code>{mine.ticketCode || mine.token}</code></p></>}
        </section>}

        {route.view === "checkin" && <section className="live-panel"><button className="back" onClick={() => go("host")}>← Host studio</button>
          {!event || !isHost ? <p>Only the event host can check guests in.</p> : <><h1>Door check-in · {event.title}</h1><p>Check-in opens on the gathering day, up to two hours before it starts, and closes when it ends. Used and removed passes are rejected.</p>
            {event.date !== today ? <p className="live-next-step">Come back on {dateLabel(event.date)} to check guests in.</p> : <>
              <form onSubmit={(e) => { e.preventDefault(); const pass = String(new FormData(e.currentTarget).get("pass")); run(() => livePost("/organizer/check-in", { eventId: event.id, qrToken: pass }), "Guest checked in."); }}><label>Entry code <input name="pass" required autoComplete="off"/></label><button className="primary" disabled={busy}>Check in guest</button></form>
              {!camera ? <button className="secondary" onClick={() => setCamera(true)}>Scan QR with camera</button> : <><video ref={videoRef} playsInline muted className="live-video" aria-label="QR camera preview"/><button className="secondary" onClick={() => setCamera(false)}>Stop camera</button></>}
            </>}
          </>}
        </section>}
      </main>
      <footer className="live-footer"><span>Mehfil</span><nav aria-label="Policies"><a href="/legal/guidelines">Community guidelines</a><a href="/legal/host-rules">Host rules</a><a href="/legal/terms">Terms</a><a href="/legal/privacy">Privacy</a><a href="/legal/cookies">Cookies</a><a href="/grievance">Report a concern</a></nav></footer>
    </div>
  );
}

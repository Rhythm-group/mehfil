"use client";
import { useEffect, useRef, useState } from "react";
import { conditionLabels, checkConditions } from "../lib/conditions";
import { punePhotos } from "../lib/reference-photos";
import CityPicker from "./CityPicker";
import { findCity, cityValue, sameCity } from "../lib/cities";
import PhotoUpload from "./PhotoUpload";
import DemoAccount from "./DemoAccount";
import { AUTH_KEY, DemoAuth, initialAuth, parseAuth } from "../lib/auth";
import QRCode from "qrcode";
import { gatheringDistance, Point } from "../lib/location";
import { gatheringLink } from "../lib/sharing";
import jsQR from "jsqr";
import {
  seed,
  State,
  Event,
  applyRequest,
  cancelRequest,
  decide,
  roomAccess,
  approvedCount,
  checkIn,
  addReview,
  createEvent,
  parseState,
  validateActivitySize,
  reviewTags,
  reputation,
} from "../lib/domain";
const KEY = "mehfil-demo-v1";
const categories = [
  "All gatherings",
  "Board games",
  "Music",
  "Outdoors",
  "Study & coding",
  "Sports",
  "Chess",
];
function NavIcon({ name }: { name: string }) {
  const paths: Record<string, string> = {
    "All gatherings": "M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z",
    "Board games":
      "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM7 7h.01M12 12h.01M17 17h.01M7 17h.01M17 7h.01",
    Music:
      "M9 18V5l11-2v13M9 7l11-2M6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM17 13a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
    "Study & coding": "M3 4h18v13H3ZM1 21h22M8 8l-3 3 3 3m8-6 3 3-3 3",
    Sports: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM5 5l14 14M5 19 19 5",
    Chess: "M8 3h8l-1 6 3 4v4H6v-4l3-4ZM5 21h14M7 17v4m10-4v4",
    Outdoors: "M12 3 4 13h4l-5 6h18l-5-6h4ZM12 19v3",
    Discover: "M3 10 12 3l9 7v11h-6v-7H9v7H3Z",
    "My gatherings": "M4 5h16v15H4ZM8 3v4m8-4v4M4 10h16",
    Profile:
      "M20 21v-2a6 6 0 0 0-6-6h-4a6 6 0 0 0-6 6v2M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8",
  };
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
function Art({ kind, event: item }: { kind: string; event?: Event }) {
  if (item && !seed.events.some((e) => e.id === item.id) && !item.photo)
    return (
      <div
        className="art photo-placeholder"
        role="img"
        aria-label="No gathering photo"
      >
        <NavIcon name={item.category} />
        <span>No photo yet</span>
      </div>
    );
  const photo =
    kind === "dice" ? "board-games" : kind === "record" ? "vinyl" : "park";
  return (
    <div className={`art photo-art ${kind}`}>
      <img
        src={
          item?.photo ||
          `/images/${item && punePhotos[item.id] ? punePhotos[item.id].file : photo}.webp`
        }
        alt={
          item?.photo
            ? "Gathering photo added by host"
            : item && punePhotos[item.id]
              ? punePhotos[item.id].alt
              : photo === "board-games"
                ? "Reference photograph of a carrom board in Mumbai, cropped to remove faces"
                : photo === "vinyl"
                  ? "Reference photograph of chai in clay cups in Agra"
                  : "Reference photograph of a garden in Bengaluru"
        }
        width={1200}
        height={800}
        loading="lazy"
      />
    </div>
  );
}
function priceLabel(event: Event) {
  return event.priceInr
    ? `Rs ${event.priceInr.toLocaleString("en-IN")}`
    : "Free";
}
function joinLabel(event: Event) {
  return event.priceInr
    ? `${event.joinMode === "open" ? "Join" : "Request to join"} for ${priceLabel(event)}`
    : event.joinMode === "open"
      ? "Join"
      : "Request to join";
}
function dateLabel(date: string) {
  return new Date(date + "T12:00:00+05:30").toLocaleDateString("en-IN", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "Asia/Kolkata",
  });
}
function timeLabel(time: string) {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}${m ? ":" + String(m).padStart(2, "0") : ""} ${h >= 12 ? "pm" : "am"}`;
}
export default function App() {
  const [createCity, setCreateCity] = useState("");
  const [createPricing, setCreatePricing] = useState("free");
  const [createPrice, setCreatePrice] = useState("");
  const [createIncludes, setCreateIncludes] = useState("");
  const [createPhoto, setCreatePhoto] = useState("");
  const [radius, setRadius] = useState("50");
  const [position, setPosition] = useState<Point | null>(null);
  const [locationStatus, setLocationStatus] = useState("idle");
  const locationGeneration = useRef(0);
  function chooseManualCity(value: string) {
    locationGeneration.current++;
    setPosition(null);
    setLocationStatus("manual");
    setCity(value);
    setArea("Every neighbourhood");
  }
  function locate() {
    if (!navigator.geolocation) {
      setLocationStatus("unavailable");
      return;
    }
    const generation = ++locationGeneration.current;
    setLocationStatus("locating");
    navigator.geolocation.getCurrentPosition(
      (result) => {
        if (generation !== locationGeneration.current) return;
        if (Date.now() - result.timestamp >= 15 * 60 * 1000) {
          setLocationStatus("expired");
          return;
        }
        setPosition({
          latitude: result.coords.latitude,
          longitude: result.coords.longitude,
        });
        setCity("");
        setArea("Every neighbourhood");
        setLocationStatus("nearby");
      },
      () => {
        if (generation === locationGeneration.current) {
          setPosition(null);
          setLocationStatus("denied");
        }
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 0 },
    );
  }
  useEffect(() => {
    const initialView = new URLSearchParams(location.hash.slice(1)).get("view");
    if (!initialView || initialView === "discover") locate();
    return () => {
      locationGeneration.current++;
    };
  }, []);
  useEffect(() => {
    if (!position) return;
    const timer = setTimeout(
      () => {
        setPosition(null);
        setLocationStatus("expired");
      },
      15 * 60 * 1000,
    );
    return () => clearTimeout(timer);
  }, [position]);
  const [shareFallback, setShareFallback] = useState("");
  const [auth, setAuth] = useState<DemoAuth>(initialAuth);
  const [s, setS] = useState<State>(seed),
    [ready, setReady] = useState(false),
    [mode, setMode] = useState("guest"),
    [view, setView] = useState("discover"),
    [selected, setSelected] = useState("sunday-table"),
    [queueFilter, setQueueFilter] = useState("pending"),
    [filter, setFilter] = useState("All gatherings"),
    [area, setArea] = useState("Every neighbourhood"),
    [query, setQuery] = useState(""),
    [city, setCity] = useState(""),
    [dateFilter, setDateFilter] = useState(""),
    [notice, setNotice] = useState(""),
    [clock, setClock] = useState("before"),
    [qr, setQr] = useState(""),
    [camera, setCamera] = useState(false);
  const latestState = useRef(s);
  latestState.current = s;
  const focusAfterNavigation = useRef(false);
  const createForm = useRef<HTMLFormElement>(null);
  const returnToEvent = useRef<string | null>(null);
  const returnToHosting = useRef(false);
  const video = useRef<HTMLVideoElement>(null),
    stream = useRef<MediaStream | null>(null);
  useEffect(() => {
    try {
      const savedAuth = localStorage.getItem(AUTH_KEY);
      if (savedAuth) setAuth(parseAuth(savedAuth));
    } catch {
      setNotice(
        "Could not load your session. Sign in again; saved gatherings are kept separately.",
      );
    }
    try {
      const saved = localStorage.getItem(KEY);
      if (saved) setS(parseState(saved));
    } catch {
      setNotice(
        "Could not load saved gathering data. Restoring the original gatherings.",
      );
    }
    setReady(true);
  }, []);
  useEffect(() => {
    if (ready)
      try {
        localStorage.setItem(KEY, JSON.stringify(s));
      } catch {
        setNotice(
          "Browser storage is full or unavailable. Changes will not survive a reload.",
        );
      }
  }, [s, ready]);
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY || e.key === null)
        try {
          setS(e.newValue ? parseState(e.newValue) : structuredClone(seed));
          if (!e.newValue) setCamera(false);
        } catch {
          setNotice(
            "Another tab saved invalid gathering data. This tab kept its last valid state.",
          );
        }
      if (e.key === AUTH_KEY || e.key === null) {
        try {
          setAuth(
            e.newValue ? parseAuth(e.newValue) : structuredClone(initialAuth),
          );
          setCamera(false);
          setNotice("Account changed in another tab.");
        } catch {
          setNotice(
            "Another tab saved an invalid session. This tab kept its current account.",
          );
        }
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  useEffect(() => {
    const restore = () => {
      const params = new URLSearchParams(location.hash.slice(1));
      const next = params.get("view") || "discover";
      if (
        [
          "discover",
          "event",
          "plans",
          "dashboard",
          "create",
          "room",
          "pass",
          "scanner",
          "reviews",
          "account",
          "notifications",
        ].includes(next)
      )
        setView(next);
      else setView("discover");
      setSelected(params.get("event") || "sunday-table");
      setMode(params.get("mode") === "host" ? "host" : "guest");
      setCamera(false);
    };
    restore();
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);
  useEffect(() => {
    if (ready)
      try {
        localStorage.setItem(AUTH_KEY, JSON.stringify(auth));
      } catch {
        setNotice("Session could not be saved.");
      }
  }, [auth, ready]);
  const profile = auth.profiles.find((p) => p.id === auth.activeId);
  const event = s.events.find((e) => e.id === selected) || s.events[0],
    user = profile?.id || "anonymous";
  const mine = s.requests.find(
      (r) => r.eventId === event.id && r.user === user,
    ),
    access = roomAccess(s, event.id, user);
  const token = mine?.status === "approved" ? mine.token : "";
  const protectedView = [
    "plans",
    "dashboard",
    "create",
    "room",
    "pass",
    "scanner",
    "reviews",
    "notifications",
  ].includes(view);
  const displayView =
    (protectedView && !profile) ||
    (["create", "dashboard", "scanner"].includes(view) &&
      !profile?.hostVerified)
      ? "account"
      : ready &&
          ["event", "room", "pass", "scanner", "reviews", "dashboard"].includes(
            view,
          ) &&
          !s.events.some((e) => e.id === selected)
        ? "missing"
        : view;
  const hostAllowed = !!profile?.hostVerified;
  useEffect(() => {
    setClock("before");
  }, [selected]);
  useEffect(() => {
    if (focusAfterNavigation.current) {
      document.getElementById("main-content")?.focus({ preventScroll: true });
      focusAfterNavigation.current = false;
    }
  }, [displayView, selected]);
  useEffect(() => {
    if (displayView !== "create" || !ready || !createForm.current) return;
    createForm.current.reset();
    setCreatePricing("free");
    setCreatePrice("");
    setCreateIncludes("");
    setCreatePhoto("");
    setCreateCity(city);
    try {
      const saved = localStorage.getItem("mehfil-draft-" + user);
      if (!saved) return;
      const values = JSON.parse(saved);
      setCreatePricing(values.pricing === "paid" ? "paid" : "free");
      setCreatePrice(
        typeof values.priceInr === "string" ? values.priceInr : "",
      );
      setCreateIncludes(
        typeof values.includes === "string" ? values.includes : "",
      );
      if (typeof values.city === "string")
        setCreateCity(
          findCity(values.city) ? cityValue(findCity(values.city)!) : "",
        );
      if (typeof values.photo === "string") setCreatePhoto(values.photo);
      if (!values || typeof values !== "object") return;
      for (const field of Array.from(createForm.current.elements)) {
        const el = field as HTMLInputElement;
        if (el.name === "adultsOnly") {
          el.checked = values.adultsOnly === "on";
          continue;
        }
        if (
          el.name &&
          typeof values[el.name] === "string" &&
          el.type !== "checkbox"
        )
          el.value = values[el.name];
      }
    } catch {
      setNotice("Could not restore this draft. Start a new one.");
    }
  }, [displayView, ready, user]);
  useEffect(() => {
    let cancelled = false;
    setQr("");
    if (token)
      QRCode.toDataURL(token, { width: 240, margin: 1 })
        .then((value) => {
          if (!cancelled) setQr(value);
        })
        .catch(() => {
          if (!cancelled)
            setNotice("Could not create pass. Use the entry code instead.");
        });
    return () => {
      cancelled = true;
    };
  }, [token]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 10000);
    return () => window.clearTimeout(timer);
  }, [notice]);
  function update(fn: (state: State) => State, success: string) {
    try {
      const next = fn(s);
      validateActivitySize(next);
      setS(next);
      setNotice(success);
      return true;
    } catch (e) {
      setNotice((e as Error).message);
      return false;
    }
  }
  function go(next: string, id?: string, nextMode = mode) {
    setCamera(false);
    setShareFallback("");
    if (id) setSelected(id);
    focusAfterNavigation.current = true;
    setView(next);
    setMode(nextMode);
    const params = new URLSearchParams({
      view: next,
      event: id || selected,
      mode: nextMode,
    });
    history.pushState(null, "", "#" + params);
    setNotice("");
    window.scrollTo(0, 0);
  }
  async function shareGathering(destination: "event" | "room") {
    const url = gatheringLink(location.origin, event.id, destination);
    const title = `${event.title} | Mehfil`;
    setShareFallback("");
    try {
      if (navigator.share) {
        await navigator.share({
          title,
          text:
            destination === "room"
              ? "Open the gathering room on Mehfil."
              : "Join me at this gathering on Mehfil.",
          url,
        });
        return;
      }
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        setNotice(
          destination === "room"
            ? "Room link copied. Only approved guests can enter."
            : "Gathering link copied.",
        );
        return;
      }
    } catch (error) {
      if ((error as Error).name === "AbortError") return;
    }
    setShareFallback(url);
    setNotice("Select and copy the link below.");
  }
  function scan(token: string) {
    try {
      setS(checkIn(latestState.current, token.trim(), event.id, user));
      setCamera(false);
      setNotice("Guest checked in. This pass cannot be used again.");
    } catch (e) {
      setNotice((e as Error).message);
    }
  }
  useEffect(() => {
    if (!camera) return;
    let stopped = false,
      frame = 0;
    async function start() {
      try {
        const media = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
        });
        if (stopped) {
          media.getTracks().forEach((t) => t.stop());
          return;
        }
        stream.current = media;
        if (video.current) {
          video.current.srcObject = media;
          await video.current.play();
        }
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        function tick() {
          if (stopped) return;
          const v = video.current;
          if (v && v.readyState === 4 && ctx) {
            canvas.width = v.videoWidth;
            canvas.height = v.videoHeight;
            ctx.drawImage(v, 0, 0);
            const img = ctx.getImageData(0, 0, canvas.width, canvas.height),
              code = jsQR(img.data, img.width, img.height);
            if (code) {
              scan(code.data);
              setCamera(false);
              return;
            }
          }
          frame = requestAnimationFrame(tick);
        }
        tick();
      } catch (error) {
        if (stopped) return;
        const name = error instanceof DOMException ? error.name : "";
        setNotice(
          name === "NotAllowedError"
            ? "Camera permission denied. Allow camera access in your browser settings, or use an entry code."
            : name === "NotFoundError"
              ? "No camera found. Connect a camera, or use an entry code."
              : "Camera unavailable. Use a supported browser over HTTPS, or use an entry code.",
        );
        setCamera(false);
      }
    }
    start();
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      stream.current?.getTracks().forEach((t) => t.stop());
    };
  }, [camera]);
  useEffect(() => {
    setQueueFilter(event.joinMode === "open" ? "approved" : "pending");
  }, [event.id, event.joinMode]);
  const titles: Record<string, string> = {
    discover: position
      ? "Gatherings near you"
      : city.trim()
        ? `Gatherings in ${city.trim()}`
        : "Gatherings everywhere",
    event: event.title,
    room: `${event.title} - Room`,
    pass: `${event.title} - Entry pass`,
    scanner: "Door check-in",
    reviews: "Feedback",
    plans: "My gatherings",
    dashboard: "Host studio",
    create: "Create a gathering",
    account: "Profile",
    notifications: "Updates",
    missing: "Gathering not found",
  };

  useEffect(() => {
    if (!ready || window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      return;
    const main = document.getElementById("main-content");
    const animation = main?.animate(
      [
        { opacity: 0.7, transform: "translateY(5px)" },
        { opacity: 1, transform: "translateY(0)" },
      ],
      { duration: 160, easing: "cubic-bezier(.2,.7,.2,1)" },
    );
    return () => animation?.cancel();
  }, [displayView, selected, ready]);
  const visible = s.events
    .filter(
      (e) =>
        (!position ||
          radius === "anywhere" ||
          (gatheringDistance(position, e) !== null &&
            gatheringDistance(position, e)! <= Number(radius))) &&
        (!city.trim() || sameCity(e.city || "", city)) &&
        (filter === "All gatherings" || e.category === filter) &&
        (area === "Every neighbourhood" || e.area === area) &&
        (!dateFilter || e.date === dateFilter) &&
        `${e.title} ${e.description} ${e.area} ${e.city || ""} ${e.category}`
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    .sort((a, b) =>
      position
        ? (gatheringDistance(position, a) ?? Infinity) -
          (gatheringDistance(position, b) ?? Infinity)
        : 0,
    );
  return (
    <>
      <title>{`${titles[displayView] || "Mehfil"} | Mehfil`}</title>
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
        <button className="wordmark" onClick={() => go("discover")}>
          mehfil<span>✳</span>
        </button>
        <div className="city-label">
          <div>
            <CityPicker
              label="City"
              value={city}
              onChange={chooseManualCity}
              onLocate={locate}
              locating={locationStatus === "locating"}
              placeholder={position ? "Near you" : "All Indian cities"}
            />
            {city && (
              <button
                className="city-reset"
                onClick={() => {
                  chooseManualCity("");
                }}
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
            onClick={() => go("discover")}
          >
            <NavIcon name="Discover" />
            Discover
          </button>
          <button
            className={displayView === "plans" ? "active" : ""}
            aria-current={displayView === "plans" ? "page" : undefined}
            onClick={() => go("plans")}
          >
            <NavIcon name="My gatherings" />
            My gatherings
          </button>
          <button
            className={displayView === "account" ? "active" : ""}
            aria-current={displayView === "account" ? "page" : undefined}
            onClick={() => go("account")}
          >
            <NavIcon name="Profile" />
            Profile
          </button>
        </nav>
        <button
          className="mode"
          onClick={() => {
            if (!profile || (!hostAllowed && mode === "guest")) {
              returnToHosting.current = true;
              go("account");
              setNotice("Sign in and finish host setup first.");
              return;
            }
            setMode(mode === "guest" ? "host" : "guest");
            go(
              mode === "guest" ? "dashboard" : "discover",
              mode === "guest"
                ? s.events.find((e) => e.host === user)?.id
                : undefined,
              mode === "guest" ? "host" : "guest",
            );
          }}
        >
          {mode === "guest" ? "Host studio" : "Browse gatherings"}{" "}
          <span>↗</span>
        </button>
        <div className="account-actions">
          <button onClick={() => go("account")}>
            {profile ? profile.name + " · Profile" : "Sign in"}
          </button>
          {profile && (
            <button onClick={() => go("notifications")}>
              Updates{" "}
              {s.requests.filter(
                (r) =>
                  r.user === user ||
                  s.events.some((e) => e.id === r.eventId && e.host === user),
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
            onClick={() => setNotice("")}
          >
            ×
          </button>
        </div>
      )}
      <main id="main-content" tabIndex={-1} data-ready={ready}>
        {shareFallback && (
          <div className="share-fallback">
            <label htmlFor="share-link">Link to share</label>
            <input
              id="share-link"
              readOnly
              value={shareFallback}
              onFocus={(e) => e.target.select()}
            />
            <button onClick={() => setShareFallback("")}>Close link</button>
          </div>
        )}
        {displayView === "missing" && (
          <section className="empty">
            <p className="eyebrow">GATHERING NOT FOUND</p>
            <h1>This link has no gathering here.</h1>
            <p>
              This gathering may have been removed or is not available on this
              device.
            </p>
            <button
              className="primary"
              onClick={() => go("discover", "sunday-table", "guest")}
            >
              Browse gatherings
            </button>
          </section>
        )}
        {displayView === "account" && (
          <DemoAccount
            key={auth.activeId || "signed-out"}
            auth={auth}
            onChange={(a) => {
              setAuth(a);
              setView("account");
              setMode(
                a.profiles.find((p) => p.id === a.activeId)?.hostVerified
                  ? "host"
                  : "guest",
              );
            }}
            continueLabel={
              returnToHosting.current && hostAllowed
                ? "Continue to Host studio"
                : undefined
            }
            onDone={() => {
              if (returnToHosting.current && hostAllowed) {
                returnToHosting.current = false;
                go(
                  "dashboard",
                  s.events.find((e) => e.host === user)?.id,
                  "host",
                );
                return;
              }
              const id = returnToEvent.current;
              returnToEvent.current = null;
              go(id ? "event" : "discover", id || undefined, "guest");
              setMode("guest");
            }}
            onBrowse={() => {
              returnToEvent.current = null;
              returnToHosting.current = false;
              go("discover", undefined, "guest");
            }}
            onError={setNotice}
          />
        )}
        {displayView === "notifications" && (
          <>
            <section className="page-heading">
              <h1>Your updates.</h1>
            </section>
            {s.requests
              .filter(
                (r) =>
                  r.user === user ||
                  s.events.some((e) => e.id === r.eventId && e.host === user),
              )
              .map((r) => (
                <article className="plan-row update-card" key={r.id}>
                  <div className="update-photo">
                    <Art
                      event={s.events.find((e) => e.id === r.eventId)}
                      kind={
                        s.events.find((e) => e.id === r.eventId)?.symbol ||
                        "dice"
                      }
                    />
                  </div>
                  <div className="update-content">
                    <span className={`update-status status-${r.status}`}>
                      {r.checkedIn
                        ? "Checked in"
                        : r.status === "pending"
                          ? s.events.some(
                              (e) => e.id === r.eventId && e.host === user,
                            )
                            ? "Needs your review"
                            : "Awaiting host"
                          : r.status === "approved"
                            ? s.events.some(
                                (e) => e.id === r.eventId && e.host === user,
                              )
                              ? "Guest approved"
                              : "You're on the list"
                            : r.status === "cancelled"
                              ? "Cancelled"
                              : "Request closed"}
                    </span>
                    <h2>{s.events.find((e) => e.id === r.eventId)?.title}</h2>
                    <p>
                      {auth.profiles.find((p) => p.id === r.user)?.name ||
                        r.user}
                      : {r.status}
                      {r.checkedIn ? " · Checked in" : ""}
                    </p>
                    <p className="update-next">
                      {s.events.some(
                        (e) => e.id === r.eventId && e.host === user,
                      )
                        ? r.status === "pending"
                          ? "A guest is waiting for your decision."
                          : "Your guest list is up to date."
                        : r.checkedIn
                          ? "You're checked in. Enjoy the gathering."
                          : r.status === "pending"
                            ? "Your host will review your request. You'll find their decision here."
                            : r.status === "approved"
                              ? "Your place is confirmed. Open the room for the plan and your entry pass."
                              : "Explore another gathering when you're ready."}
                    </p>
                    <small>
                      {dateLabel(
                        s.events.find((e) => e.id === r.eventId)?.date ||
                          s.events[0].date,
                      )}{" "}
                      · {s.events.find((e) => e.id === r.eventId)?.area}
                    </small>
                  </div>
                  <button
                    className="secondary"
                    onClick={() =>
                      go(
                        s.events.some(
                          (e) => e.id === r.eventId && e.host === user,
                        )
                          ? "dashboard"
                          : r.status === "approved"
                            ? "room"
                            : "event",
                        r.eventId,
                      )
                    }
                  >
                    {s.events.some((e) => e.id === r.eventId && e.host === user)
                      ? "Review guest list"
                      : r.status === "approved"
                        ? "Open room"
                        : "View gathering"}
                  </button>
                </article>
              ))}
            {!s.requests.some(
              (r) =>
                r.user === user ||
                s.events.some((e) => e.id === r.eventId && e.host === user),
            ) && (
              <div className="empty">
                <h2>No updates yet.</h2>
                <span className="empty-update-icon" aria-hidden="true">
                  ⌁
                </span>
                <p>
                  Your plans start with a hello. Find a gathering and request a
                  place.
                </p>
                <button className="primary" onClick={() => go("discover")}>
                  Explore gatherings
                </button>
              </div>
            )}
          </>
        )}

        {displayView === "discover" && (
          <>
            <section className="discovery">
              <div className="browse-heading">
                <h1>Find your kind of plan</h1>
                <p>
                  {position
                    ? radius === "anywhere"
                      ? "Anywhere · Nearest first"
                      : `Within ${radius} km · Nearest first`
                    : "Choose an Indian city or use your location"}
                </p>
                {position && (
                  <small>
                    Approximate distance to the area or city centre, not the
                    private venue.
                  </small>
                )}
                {["denied", "unavailable", "expired"].includes(
                  locationStatus,
                ) && (
                  <p className="location-fallback" aria-live="polite">
                    {locationStatus === "expired"
                      ? "Location expired. Update it or enter a city above."
                      : "Enter a city above to find gatherings."}
                  </p>
                )}
              </div>
              {position && (
                <div className="distance-control">
                  <label htmlFor="radius">Distance</label>
                  <select
                    id="radius"
                    aria-label="Search distance"
                    value={radius}
                    disabled={!position}
                    onChange={(e) => setRadius(e.target.value)}
                  >
                    {["5", "10", "25", "50", "100", "anywhere"].map((value) => (
                      <option key={value} value={value}>
                        {value === "anywhere"
                          ? "Anywhere"
                          : `Within ${value} km`}
                      </option>
                    ))}
                  </select>
                  {!position && (
                    <small>Use your location to set a distance.</small>
                  )}
                </div>
              )}
              <div className="filters">
                <div className="search-row">
                  <label className="sr" htmlFor="search">
                    Search gatherings
                  </label>
                  <input
                    id="search"
                    placeholder="Search gatherings or places"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                  {query && (
                    <button
                      className="clear-search"
                      aria-label="Clear search"
                      onClick={() => {
                        setQuery("");
                        document.getElementById("search")?.focus();
                      }}
                    >
                      Clear ×
                    </button>
                  )}
                  <label className="sr" htmlFor="area">
                    Neighbourhood
                  </label>
                  <select
                    id="area"
                    value={area}
                    onChange={(e) => setArea(e.target.value)}
                  >
                    {[
                      "Every neighbourhood",
                      ...new Set(
                        s.events
                          .filter(
                            (e) => !city.trim() || sameCity(e.city || "", city),
                          )
                          .map((e) => e.area),
                      ),
                    ].map((a) => (
                      <option key={a}>{a}</option>
                    ))}
                  </select>
                  <label className="sr" htmlFor="date-filter">
                    Gathering date
                  </label>
                  <input
                    id="date-filter"
                    type="date"
                    aria-label="Gathering date"
                    value={dateFilter}
                    onChange={(e) => setDateFilter(e.target.value)}
                  />
                </div>
              </div>
              <div
                className="category-tabs"
                role="group"
                aria-label="Categories"
              >
                {categories.map((c) => (
                  <button
                    key={c}
                    className={filter === c ? "selected" : ""}
                    aria-pressed={filter === c}
                    onClick={() => setFilter(c)}
                  >
                    <span className="category-art" aria-hidden="true">
                      <NavIcon name={c} />
                    </span>
                    {c}
                  </button>
                ))}
              </div>
              <div
                className="browse-dates"
                role="group"
                aria-label="Quick date filters"
              >
                <span>When</span>
                <button
                  className={!dateFilter ? "selected" : ""}
                  aria-pressed={!dateFilter}
                  onClick={() => setDateFilter("")}
                >
                  Any date
                </button>
                {Array.from(new Set(s.events.map((e) => e.date)))
                  .sort()
                  .slice(0, 3)
                  .map((date) => (
                    <button
                      key={date}
                      className={dateFilter === date ? "selected" : ""}
                      aria-pressed={dateFilter === date}
                      onClick={() => setDateFilter(date)}
                    >
                      {dateLabel(date)}
                    </button>
                  ))}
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
                      onClick={() => setFilter("All gatherings")}
                      aria-label={`Remove category filter: ${filter}`}
                    >
                      {filter} <span aria-hidden="true">×</span>
                    </button>
                  )}
                  {area !== "Every neighbourhood" && (
                    <button
                      onClick={() => setArea("Every neighbourhood")}
                      aria-label={`Remove neighbourhood filter: ${area}`}
                    >
                      {area} <span aria-hidden="true">×</span>
                    </button>
                  )}
                  {dateFilter && (
                    <button
                      onClick={() => setDateFilter("")}
                      aria-label="Remove date filter"
                    >
                      {dateLabel(dateFilter)} <span aria-hidden="true">×</span>
                    </button>
                  )}
                  {query.trim() && (
                    <button
                      onClick={() => setQuery("")}
                      aria-label="Remove search filter"
                    >
                      "{query.trim()}" <span aria-hidden="true">×</span>
                    </button>
                  )}
                  <button
                    className="reset-filters"
                    onClick={() => {
                      chooseManualCity("");
                      setFilter("All gatherings");
                      setCity("");
                      setArea("Every neighbourhood");
                      setQuery("");
                      setDateFilter("");
                    }}
                  >
                    Reset all
                  </button>
                </div>
              )}
              <p className="sr" role="status" aria-atomic="true">
                {visible.length}{" "}
                {visible.length === 1 ? "gathering" : "gatherings"} found.
              </p>
              <div className="section-top">
                <h2>Upcoming gatherings</h2>
                <span>{visible.length} plans · Free and paid</span>
              </div>
              <div className="event-grid">
                {visible.map((e) => (
                  <article className="event-preview" key={e.id}>
                    <button
                      className="art-link"
                      onClick={() => go("event", e.id)}
                      aria-label={`View ${e.title}`}
                    >
                      <Art kind={e.symbol} event={e} />
                    </button>
                    {e.adultsOnly && (
                      <span className="age-badge">
                        {e.conditions?.minAge || 18}+ only
                      </span>
                    )}
                    <div className="event-meta">
                      {dateLabel(e.date)} · {timeLabel(e.time)}{" "}
                      <span>{priceLabel(e)}</span>
                    </div>
                    <button
                      className="title-link"
                      onClick={() => go("event", e.id)}
                    >
                      <h3>{e.title}</h3>
                    </button>
                    <p>
                      {e.area}
                      {e.city ? `, ${e.city}` : ""} · Hosted by{" "}
                      {auth.profiles.find((p) => p.id === e.host)?.name ||
                        "Host"}
                    </p>
                    {s.requests.find(
                      (r) => r.eventId === e.id && r.user === user,
                    ) && (
                      <p className="feed-status">
                        Your request:{" "}
                        {
                          s.requests.find(
                            (r) => r.eventId === e.id && r.user === user,
                          )?.status
                        }
                      </p>
                    )}
                    {position && (
                      <p className="distance">
                        About {Math.round(gatheringDistance(position, e) || 0)}{" "}
                        km to {e.publicPoint ? "area centre" : "city centre"}
                      </p>
                    )}
                    <div className="event-bottom">
                      <span>
                        {e.category} / {e.capacity - approvedCount(s, e.id)}{" "}
                        spots left
                      </span>
                      <button
                        aria-label={`Open ${e.title}`}
                        onClick={() => go("event", e.id)}
                      >
                        ↗
                      </button>
                    </div>
                  </article>
                ))}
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
                      onClick={() => setRadius("anywhere")}
                    >
                      Search anywhere
                    </button>
                  )}
                  <button
                    onClick={() => {
                      chooseManualCity("");
                      setFilter("All gatherings");
                      setCity("");
                      setArea("Every neighbourhood");
                      setQuery("");
                      setDateFilter("");
                    }}
                  >
                    Clear filters
                  </button>
                </div>
              )}
            </section>
            {!position && (
              <section className="hero feed-intro feature-hero">
                <div className="feature-copy">
                  <h2>{s.events[0].title}</h2>
                  <p>
                    {s.events[0].category} · {s.events[0].area}
                  </p>

                  <button
                    className="feature-cta"
                    onClick={() => go("event", s.events[0].id)}
                  >
                    View gathering <span aria-hidden="true">↗</span>
                  </button>
                  <small>Small groups · Alcohol-free</small>
                </div>
                <button
                  className="feature-visual"
                  aria-label={`Featured gathering: ${s.events[0].title}`}
                  onClick={() => go("event", s.events[0].id)}
                >
                  <Art kind={s.events[0].symbol} event={s.events[0]} />

                  <span className="feature-caption">
                    <span>
                      {dateLabel(s.events[0].date)} · {s.events[0].area}
                    </span>
                    <strong>{s.events[0].title}</strong>
                    <span>
                      {priceLabel(s.events[0])} entry{" "}
                      <span aria-hidden="true">↗</span>
                    </span>
                  </span>
                </button>
              </section>
            )}
            <section className="local-note">
              <h2>Before you go</h2>
              <p>
                Join an open gathering instantly, or request a place for the
                host to review.
              </p>
            </section>
          </>
        )}
        {displayView === "event" && (
          <>
            <button className="back" onClick={() => go("discover")}>
              ← All gatherings
            </button>
            <button
              className="share-button secondary"
              onClick={() => shareGathering("event")}
            >
              Share gathering
            </button>
            {!seed.events.some((e) => e.id === event.id) && (
              <p className="share-local-note">
                This gathering is saved on this browser. Its link only opens
                where it is already saved.
              </p>
            )}
            <div className="detail-layout">
              <section>
                <Art kind={event.symbol} event={event} />
                <p className="eyebrow detail-eyebrow">
                  {event.category} · {event.area}
                </p>
                <h1 className="detail-title">{event.title}</h1>
                {event.adultsOnly && (
                  <span className="age-badge">
                    {event.conditions?.minAge || 18}+ only
                  </span>
                )}
                <h2 className="sr">Event details</h2>
                <dl className="facts">
                  <div>
                    <dt>When</dt>
                    <dd>
                      {dateLabel(event.date)} · {timeLabel(event.time)} to{" "}
                      {timeLabel(event.end)} IST
                    </dd>
                  </div>
                  <div>
                    <dt>Where</dt>
                    <dd>
                      {event.area}
                      {event.city ? `, ${event.city}` : ""}
                      <br />
                      <small>
                        Exact address stays private until approval and the day
                        of the gathering.
                      </small>
                    </dd>
                  </div>
                  <div>
                    <dt>Your host</dt>
                    <dd>
                      {auth.profiles.find((p) => p.id === event.host)?.name ||
                        event.host}{" "}
                      ·{" "}
                      {auth.profiles.find((p) => p.id === event.host)?.verified
                        ? "✓ Profile complete"
                        : "Profile incomplete"}
                    </dd>
                  </div>
                </dl>
                <h2>About this gathering</h2>
                <p className="lead">{event.description}</p>
                <section className="meet-host" aria-label="Meet your host">
                  <div className="host-card-top">
                    <span className="host-initial" aria-hidden="true">
                      {(
                        auth.profiles.find((p) => p.id === event.host)?.name ||
                        "Host"
                      ).charAt(0)}
                    </span>
                    <div>
                      <p>Meet your host</p>
                      <h2>
                        {auth.profiles.find((p) => p.id === event.host)?.name ||
                          "Host"}
                      </h2>
                      <small>
                        {event.area}
                        {event.city ? `, ${event.city}` : ""}
                      </small>
                    </div>
                  </div>

                  <div className="host-context">
                    <span>
                      {s.events.filter((e) => e.host === event.host).length}{" "}
                      {s.events.filter((e) => e.host === event.host).length ===
                      1
                        ? "gathering"
                        : "gatherings"}{" "}
                      on Mehfil
                    </span>
                    <span>{event.capacity} spots in this group</span>
                  </div>
                  <details>
                    <summary>More from this host</summary>
                    {s.events
                      .filter((e) => e.host === event.host)
                      .map((e) => (
                        <button
                          key={e.id}
                          className="host-other-event"
                          onClick={() => go("event", e.id)}
                        >
                          <span>
                            {e.title}
                            <small>
                              {dateLabel(e.date)} · {e.area}
                            </small>
                          </span>
                          <span aria-hidden="true">↗</span>
                        </button>
                      ))}
                  </details>
                </section>
                <section className="join-conditions">
                  <h2>Who can join</h2>
                  <p>
                    {event.joinMode === "open"
                      ? "Open to all - join instantly, subject to the conditions below."
                      : "Host approves requests before you can enter the room."}
                  </p>
                  <ul>
                    {conditionLabels(event).map((text) => (
                      <li key={text}>{text}</li>
                    ))}
                  </ul>
                </section>
                <h2>A few house rules</h2>
                <p>{event.rules}</p>
              </section>
              <aside className="join-panel" id="join-request" tabIndex={-1}>
                <h2>
                  {event.host === user
                    ? "Your gathering"
                    : mine?.status === "pending"
                      ? "Request sent"
                      : mine?.status === "approved"
                        ? mine.checkedIn
                          ? "You're checked in"
                          : "You're on the list"
                        : mine && mine.status !== "cancelled"
                          ? "Request closed"
                          : approvedCount(s, event.id) >= event.capacity
                            ? "This gathering is full"
                            : event.joinMode === "open"
                              ? "Join this gathering"
                              : "Request a place"}
                </h2>
                <p className="registration-price">{priceLabel(event)}</p>
                {!!event.priceInr && (
                  <p className="payment-note">
                    Pay at the venue. The host collects {priceLabel(event)} per
                    person. Nothing is charged here.
                    {event.includes && ` Includes: ${event.includes}.`} If you
                    cancel, no payment is due here.
                  </p>
                )}
                <p>
                  {event.capacity - approvedCount(s, event.id)} of{" "}
                  {event.capacity} spots available
                </p>
                <hr />
                {mine && mine.status !== "cancelled" ? (
                  <>
                    <p className="status-line">
                      {event.joinMode === "open" && mine.status === "approved"
                        ? "You're in"
                        : `Request ${mine.status}`}
                    </p>
                    <p>
                      {mine.status === "pending"
                        ? "Waiting for the host to approve your request."
                        : mine.status === "approved"
                          ? "Your room and pass are ready."
                          : "Request closed."}
                    </p>
                    {["pending", "approved"].includes(mine.status) &&
                      !mine.checkedIn && (
                        <button
                          className="text-button"
                          onClick={() => {
                            if (
                              confirm(
                                event.joinMode === "open"
                                  ? "Leave this gathering? Your entry pass and room access will close. You can join again while places remain."
                                  : "Cancel this request? Your entry pass and room access will close. You can request again later.",
                              )
                            )
                              update(
                                (st) => cancelRequest(st, mine.id, user),
                                event.joinMode === "open"
                                  ? "You left the gathering. Your seat, pass and room access have been released."
                                  : "Request cancelled. Your seat, pass and room access have been released.",
                              );
                          }}
                        >
                          {event.joinMode === "open"
                            ? "Leave gathering"
                            : "Cancel request"}
                        </button>
                      )}
                    {mine.status === "approved" && (
                      <>
                        <button className="primary" onClick={() => go("room")}>
                          Open room
                        </button>
                        <button
                          className="secondary"
                          onClick={() => go("pass")}
                        >
                          Your entry pass
                        </button>
                      </>
                    )}
                  </>
                ) : event.host !== user &&
                  approvedCount(s, event.id) >= event.capacity ? (
                  <div className="full-gathering">
                    <button className="primary" onClick={() => go("discover")}>
                      Find another gathering
                    </button>
                  </div>
                ) : event.host !== user ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!profile) {
                        returnToEvent.current = event.id;
                        go("account");
                        setNotice("Sign in to request a seat.");
                        return;
                      }
                      const f = new FormData(e.currentTarget);
                      try {
                        checkConditions(event, {
                          age: Number(f.get("joinAge")),
                          student: String(f.get("joinStudent")),
                          woman: String(f.get("joinWoman")),
                          profileComplete:
                            !!profile?.name.trim() && !!profile?.email,
                          response: String(f.get("conditionResponse") || ""),
                        });
                      } catch (error) {
                        setNotice((error as Error).message);
                        return;
                      }
                      const responses = [
                        f.get("joinAge")
                          ? `Age: ${f.get("joinAge")} (self-declared)`
                          : "",
                        f.get("joinStudent") === "yes"
                          ? "Student (self-declared)"
                          : "",
                        f.get("joinWoman") === "yes"
                          ? "Woman (self-declared)"
                          : "",
                        f.get("conditionResponse")
                          ? `Host note response: ${f.get("conditionResponse")}`
                          : "",
                      ]
                        .filter(Boolean)
                        .join("; ");
                      update(
                        (st) =>
                          applyRequest(
                            st,
                            event.id,
                            user,
                            [
                              String(f.get("note") || "").trim() ||
                                "No introduction added.",
                              responses,
                            ]
                              .filter(Boolean)
                              .join("\n"),
                            crypto.randomUUID(),
                            crypto.randomUUID(),
                            {
                              age: Number(f.get("joinAge")),
                              student: String(f.get("joinStudent")),
                              woman: String(f.get("joinWoman")),
                              profileComplete:
                                !!profile?.name.trim() && !!profile?.email,
                              response: String(
                                f.get("conditionResponse") || "",
                              ),
                            },
                          ),
                        event.joinMode === "open"
                          ? "You're in. Open the room for your pass and plan."
                          : "Join request sent. The host will review it.",
                      );
                    }}
                  >
                    {mine?.status === "cancelled" && (
                      <p>
                        Your previous request was cancelled. You can request
                        again below.
                      </p>
                    )}
                    <label htmlFor="note">
                      Tell the host about yourself <small>(optional)</small>
                    </label>
                    <textarea
                      id="note"
                      name="note"
                      maxLength={300}
                      placeholder="A little about you and why you would like to join"
                    />
                    {!!(event.conditions?.minAge || event.adultsOnly) && (
                      <label>
                        Your age <small>(self-declared)</small>
                        <input
                          name="joinAge"
                          type="number"
                          min={event.conditions?.minAge || 18}
                          max={120}
                          required
                        />
                      </label>
                    )}
                    {event.conditions?.studentsOnly && (
                      <label>
                        Are you a student?
                        <select name="joinStudent" required defaultValue="">
                          <option value="" disabled>
                            Select
                          </option>
                          <option value="yes">Yes</option>
                          <option value="no">No</option>
                        </select>
                      </label>
                    )}
                    {event.conditions?.womenOnly && (
                      <label>
                        Do you meet the women-only condition?
                        <select name="joinWoman" required defaultValue="">
                          <option value="" disabled>
                            Select
                          </option>
                          <option value="yes">Yes</option>
                          <option value="no">No</option>
                        </select>
                      </label>
                    )}
                    {event.conditions?.note && (
                      <label>
                        Response to the host's note
                        <textarea
                          name="conditionResponse"
                          required
                          maxLength={150}
                        />
                      </label>
                    )}
                    {event.conditions?.studentsOnly ||
                    event.conditions?.womenOnly ? (
                      <small>
                        Answers are self-declared, not identity-verified.
                      </small>
                    ) : null}
                    <button
                      className="primary"
                      disabled={approvedCount(s, event.id) >= event.capacity}
                    >
                      {joinLabel(event)}
                    </button>
                  </form>
                ) : (
                  <button className="primary" onClick={() => go("dashboard")}>
                    Manage gathering
                  </button>
                )}
              </aside>
            </div>
            {(event.host === user ||
              (mine && mine.status !== "cancelled") ||
              approvedCount(s, event.id) < event.capacity) && (
              <div className="mobile-event-action">
                <div>
                  <strong>
                    {event.priceInr
                      ? `${priceLabel(event)} per person`
                      : "Free to join"}
                  </strong>
                  <small>
                    {mine && mine.status !== "cancelled"
                      ? event.joinMode === "open" && mine.status === "approved"
                        ? "You're in"
                        : `Request ${mine.status}`
                      : `${event.capacity - approvedCount(s, event.id)} spots left · ${event.joinMode === "open" ? "Join instantly" : "Host approval"}`}
                  </small>
                </div>
                <button
                  className="primary"
                  onClick={() => {
                    if (event.host === user) go("dashboard");
                    else if (mine?.status === "approved") go("pass");
                    else if (
                      (!mine || mine.status === "cancelled") &&
                      approvedCount(s, event.id) >= event.capacity
                    )
                      go("discover");
                    else {
                      document
                        .getElementById("join-request")
                        ?.focus({ preventScroll: true });
                      document.getElementById("join-request")?.scrollIntoView({
                        behavior: window.matchMedia(
                          "(prefers-reduced-motion: reduce)",
                        ).matches
                          ? "auto"
                          : "smooth",
                        block: "start",
                      });
                    }
                  }}
                >
                  {event.host === user
                    ? "Manage gathering"
                    : mine?.status === "approved"
                      ? "Show entry pass"
                      : mine && mine.status !== "cancelled"
                        ? "View request"
                        : approvedCount(s, event.id) >= event.capacity
                          ? "Find another plan"
                          : event.joinMode === "open"
                            ? joinLabel(event)
                            : event.priceInr
                              ? joinLabel(event)
                              : "Request a seat"}
                </button>
              </div>
            )}
          </>
        )}
        {displayView === "plans" && (
          <>
            <section className="page-heading">
              <h1>My gatherings.</h1>
            </section>
            {s.requests.filter((r) => r.user === user).length === 0 ? (
              <div className="empty">
                <h2>No gatherings yet.</h2>
                <p>You haven't requested a gathering yet.</p>
                <button className="primary" onClick={() => go("discover")}>
                  Find your first gathering
                </button>
              </div>
            ) : (
              s.requests
                .filter((r) => r.user === user)
                .map((r) => {
                  const e = s.events.find((e) => e.id === r.eventId)!;
                  return (
                    <div className="plan-row gathering-plan" key={r.id}>
                      <button
                        className="plan-photo"
                        aria-label={`View ${e.title}`}
                        onClick={() => go("event", e.id)}
                      >
                        <Art kind={e.symbol} event={e} />
                      </button>
                      <div>
                        <p className="eyebrow">
                          {dateLabel(e.date)} · {r.status}
                        </p>
                        <h2>{e.title}</h2>
                        <p>
                          {e.area} · {timeLabel(e.time)}
                        </p>
                        {!!e.priceInr && (
                          <p className="collection-status">
                            {priceLabel(e)} per person ·{" "}
                            {r.status === "cancelled" ||
                            r.status === "declined" ||
                            r.status === "removed"
                              ? "No payment collected here"
                              : r.status === "pending"
                                ? "Pay host at venue if accepted"
                                : "Pay host at venue"}
                          </p>
                        )}
                        <p className="plan-next">
                          {r.status === "pending"
                            ? "Waiting for host approval. Your pass opens when you're accepted."
                            : r.status === "approved"
                              ? r.checkedIn
                                ? "Checked in. Your room is still open for the group."
                                : "You're confirmed. Your entry pass is ready."
                              : r.status === "cancelled"
                                ? "Cancelled. You can request this gathering again."
                                : "Request closed. Browse another gathering."}
                        </p>
                      </div>
                      <div className="inline-actions">
                        {r.status === "approved" && (
                          <button
                            className="primary"
                            onClick={() => go("pass", e.id)}
                          >
                            {r.checkedIn ? "Used pass" : "Entry pass"} ↗
                          </button>
                        )}
                        <button
                          className="secondary"
                          onClick={() =>
                            go(r.status === "approved" ? "room" : "event", e.id)
                          }
                        >
                          {r.status === "approved"
                            ? "Open room"
                            : "View request"}
                        </button>
                      </div>
                    </div>
                  );
                })
            )}
          </>
        )}
        {displayView === "dashboard" && (
          <>
            <section className="page-heading heading-row">
              <div>
                <h1>Your guest list.</h1>
                <p>
                  Signed in as {profile?.name}. Review requests and welcome your
                  guests.
                </p>
              </div>
              <button className="primary" onClick={() => go("create")}>
                Create a gathering +
              </button>
            </section>
            <label htmlFor="manage">Manage gathering</label>
            <select
              id="manage"
              value={event.id}
              onChange={(e) => go("dashboard", e.target.value, "host")}
            >
              {event.host !== user && (
                <option value={event.id} disabled>
                  Choose one of your gatherings
                </option>
              )}
              {s.events
                .filter((e) => e.host === user)
                .map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.title} ·{" "}
                    {auth.profiles.find((p) => p.id === e.host)?.name || "Host"}
                  </option>
                ))}
            </select>
            {event.host !== user && (
              <p className="verification-note">
                This gathering belongs to another host. Switch to its host in
                Profile to manage it. You cannot approve their requests.
              </p>
            )}
            {event.host !== user && (
              <div className="empty">
                <h2>
                  {s.events.some((e) => e.host === user)
                    ? "Choose your gathering above."
                    : "Your first guest list starts here."}
                </h2>
                <p>
                  {s.events.some((e) => e.host === user)
                    ? "Guest requests are shown only for gatherings you host."
                    : "Create your first gathering to welcome guests."}
                </p>
              </div>
            )}
            {event.host === user && (
              <>
                <section
                  className="host-event-summary"
                  aria-label="Selected host gathering"
                >
                  <Art kind={event.symbol} event={event} />
                  <div>
                    <h2>{event.title}</h2>
                    <p>
                      {dateLabel(event.date)} · {timeLabel(event.time)} to{" "}
                      {timeLabel(event.end)} IST
                    </p>
                    <p>
                      {event.area} · {event.capacity} guest capacity
                    </p>
                    <div className="inline-actions">
                      <button className="primary" onClick={() => go("scanner")}>
                        Scan guest QR
                      </button>
                      <button className="secondary" onClick={() => go("room")}>
                        Event room
                      </button>
                    </div>
                  </div>
                </section>
                <div className="dashboard-stats">
                  <div>
                    <strong>
                      {
                        s.requests.filter(
                          (r) =>
                            r.eventId === event.id && r.status === "pending",
                        ).length
                      }
                    </strong>
                    Requests to review
                  </div>
                  <div>
                    <strong>
                      {approvedCount(s, event.id)} / {event.capacity}
                    </strong>
                    Confirmed guests
                  </div>
                  <div>
                    <strong>
                      {
                        s.requests.filter(
                          (r) => r.eventId === event.id && r.checkedIn,
                        ).length
                      }
                    </strong>
                    Checked in
                  </div>
                </div>
                <div className="section-top">
                  <h2>The guest list</h2>
                </div>
                <p className="muted">
                  Choose on shared interests and the introduction, never caste,
                  religion or protected traits.
                </p>
                <div
                  className="category-tabs queue-tabs"
                  role="group"
                  aria-label="Guest list filter"
                >
                  {[
                    ...(event.joinMode === "open"
                      ? []
                      : [["pending", "Needs review"]]),
                    ["approved", "Confirmed"],
                    ["all", "All requests"],
                  ].map(([id, label]) => (
                    <button
                      key={id}
                      className={queueFilter === id ? "selected" : ""}
                      aria-pressed={queueFilter === id}
                      onClick={() => setQueueFilter(id)}
                    >
                      {label} (
                      {
                        s.requests.filter(
                          (r) =>
                            r.eventId === event.id &&
                            (id === "all" || r.status === id),
                        ).length
                      }
                      )
                    </button>
                  ))}
                </div>
                {!s.requests.some(
                  (r) =>
                    r.eventId === event.id &&
                    (queueFilter === "all" || r.status === queueFilter),
                ) && (
                  <div className="empty">
                    <h3>
                      {queueFilter === "pending"
                        ? "You're all caught up."
                        : "No guests in this view yet."}
                    </h3>
                    <p>
                      {queueFilter === "pending"
                        ? "New requests will appear here. Approved guests are under Confirmed."
                        : "Try another guest-list tab."}
                    </p>
                  </div>
                )}
                <div className="applicants">
                  {s.requests
                    .filter(
                      (r) =>
                        r.eventId === event.id &&
                        (queueFilter === "all" || r.status === queueFilter),
                    )
                    .sort(
                      (a, b) =>
                        Number(b.status === "pending") -
                        Number(a.status === "pending"),
                    )
                    .map((r) => {
                      const rep = reputation(s, r.user);
                      return (
                        <article className="applicant" key={r.id}>
                          <span className="avatar">
                            {(
                              auth.profiles.find((p) => p.id === r.user)
                                ?.name || r.user
                            ).charAt(0)}
                          </span>
                          <div>
                            <h3>
                              {auth.profiles.find((p) => p.id === r.user)
                                ?.name || r.user}{" "}
                              <small>
                                {auth.profiles.find((p) => p.id === r.user)
                                  ?.verified
                                  ? "✓ Profile complete"
                                  : "Profile incomplete"}
                              </small>
                            </h3>
                            <p>{r.note}</p>
                            {!!event.priceInr && (
                              <p className="collection-status">
                                {priceLabel(event)} · Host collects at venue. No
                                online payment.
                              </p>
                            )}
                            <span className="muted">
                              {r.status}
                              {r.checkedIn ? " · Checked in" : ""} ·{" "}
                              {rep.count
                                ? `${rep.average}/5 from ${rep.count} completed ${rep.count === 1 ? "review" : "reviews"}`
                                : "No completed reviews yet"}
                              {rep.tags.length > 0 &&
                                ` · ${rep.tags.join(", ")}`}
                            </span>
                          </div>
                          <div className="inline-actions">
                            {r.status === "pending" && event.host === user ? (
                              <>
                                <button
                                  className="primary"
                                  onClick={() =>
                                    update(
                                      (st) =>
                                        decide(st, r.id, user, "approved"),
                                      "Guest approved. Room and entry pass are now available.",
                                    )
                                  }
                                >
                                  Approve
                                </button>
                                <button
                                  className="secondary"
                                  onClick={() =>
                                    update(
                                      (st) =>
                                        decide(st, r.id, user, "declined"),
                                      "Request declined.",
                                    )
                                  }
                                >
                                  Decline
                                </button>
                              </>
                            ) : r.status === "approved" &&
                              event.host === user ? (
                              <button
                                className="text-button"
                                onClick={() => {
                                  if (
                                    confirm(
                                      "Remove this guest's room and entry pass access?",
                                    )
                                  )
                                    update(
                                      (st) => decide(st, r.id, user, "removed"),
                                      "Access removed. The pass and room are now blocked.",
                                    );
                                }}
                              >
                                Remove access
                              </button>
                            ) : null}
                          </div>
                        </article>
                      );
                    })}
                </div>
              </>
            )}
            <p className="muted">
              This is a single-browser simulation. Switching roles is for
              testing, not access control.
            </p>
          </>
        )}
        {displayView === "create" && (
          <>
            <button className="back" onClick={() => go("dashboard")}>
              ← Host studio
            </button>
            <section className="page-heading">
              <h1>Host a gathering.</h1>
              <p>Your plan, your price · Alcohol-free</p>
              <small>Your draft saves as you go on this device.</small>
            </section>
            <form
              className="create-form"
              ref={createForm}
              onChange={(e) => {
                try {
                  const data = Object.fromEntries(
                    new FormData(e.currentTarget).entries(),
                  );
                  localStorage.setItem(
                    "mehfil-draft-" + user,
                    JSON.stringify(data),
                  );
                } catch {
                  setNotice(
                    "Draft could not be saved. Keep this page open until you finish.",
                  );
                }
              }}
              onSubmit={(e) => {
                e.preventDefault();
                if (!hostAllowed) {
                  setNotice("Complete host setup in your profile first.");
                  return;
                }
                const f = new FormData(e.currentTarget),
                  date = String(f.get("date")),
                  time = String(f.get("time")),
                  end = String(f.get("end"));
                if (date < "2026-10-29" || end <= time) {
                  setNotice(
                    "Choose an upcoming date and an end time after the start.",
                  );
                  return;
                }
                if (
                  f.get("pricing") === "paid" &&
                  (!Number.isInteger(Number(f.get("priceInr"))) ||
                    Number(f.get("priceInr")) < 1)
                ) {
                  setNotice(
                    "Enter the paid price in whole rupees, at least Rs 1.",
                  );
                  return;
                }
                const address = String(f.get("address")).trim(),
                  rules = String(f.get("rules")).trim();
                if (!address || !rules) {
                  setNotice(
                    "Enter a meeting address and house rules before creating the gathering.",
                  );
                  return;
                }
                const created: Event = {
                  id: crypto.randomUUID(),
                  title: String(f.get("title")).trim(),
                  category: String(f.get("category")),
                  area: String(f.get("area")).trim(),
                  city: String(f.get("city")).trim(),
                  date,
                  time,
                  end,
                  capacity: Number(f.get("capacity")),
                  host: user,
                  ...(createPhoto ? { photo: createPhoto } : {}),
                  description: String(f.get("description")).trim(),
                  priceInr:
                    f.get("pricing") === "paid" ? Number(f.get("priceInr")) : 0,
                  includes: String(f.get("includes") || "").trim(),
                  rules:
                    "Alcohol-free. " +
                    (f.get("pricing") === "paid"
                      ? `Host collects Rs ${f.get("priceInr")} at the venue. `
                      : "Free entry. ") +
                    rules,
                  adultsOnly: Number(f.get("minAge")) >= 18,
                  joinMode: f.get("joinMode") === "open" ? "open" : "approval",
                  conditions: {
                    minAge: Number(f.get("minAge")) as 0 | 18 | 21,
                    studentsOnly: f.get("studentsOnly") === "yes",
                    womenOnly: f.get("womenOnly") === "yes",
                    profileRequired: f.get("profileRequired") === "yes",
                    friendsWelcome: f.get("friendsWelcome") === "yes",
                    note: String(f.get("conditionNote") || "").trim(),
                  },
                  address: address,
                  color: "orange",
                  symbol:
                    String(f.get("category")) === "Music"
                      ? "record"
                      : String(f.get("category")) === "Outdoors"
                        ? "sun"
                        : "dice",
                };
                let next: State;
                try {
                  next = createEvent(s, created);
                } catch (error) {
                  setNotice((error as Error).message);
                  return;
                }
                try {
                  localStorage.setItem(KEY, JSON.stringify(next));
                } catch {
                  setNotice(
                    "Gathering could not be saved. Your draft is kept. Free browser storage and try again.",
                  );
                  return;
                }
                setS(next);
                try {
                  localStorage.removeItem("mehfil-draft-" + user);
                } catch {}
                go("dashboard", created.id, "host");
                setNotice(
                  "Gathering created locally. Nothing has been published.",
                );
              }}
            >
              <fieldset className="host-conditions">
                <legend>Entry price</legend>
                <label>
                  Free or paid
                  <select
                    name="pricing"
                    value={createPricing}
                    onChange={(e) => setCreatePricing(e.target.value)}
                  >
                    <option value="free">Free</option>
                    <option value="paid">Paid - host collects at venue</option>
                  </select>
                </label>
                {createPricing === "paid" && (
                  <>
                    <label>
                      Price per person (INR)
                      <input
                        name="priceInr"
                        value={createPrice}
                        onChange={(e) => setCreatePrice(e.target.value)}
                        type="number"
                        min="1"
                        max="100000"
                        step="1"
                        required
                      />
                    </label>
                    <label>
                      What's included (optional)
                      <textarea
                        name="includes"
                        maxLength={300}
                        value={createIncludes}
                        onChange={(e) => setCreateIncludes(e.target.value)}
                      />
                    </label>
                  </>
                )}
                <small>
                  No online payment is collected. Guests pay the host at the
                  venue. Free gatherings have no entry charge.
                </small>
              </fieldset>
              <PhotoUpload
                key={user}
                value={createPhoto}
                onChange={(value) => {
                  setCreatePhoto(value);
                  try {
                    if (createForm.current) {
                      const data = Object.fromEntries(
                        new FormData(createForm.current).entries(),
                      );
                      data.photo = value;
                      localStorage.setItem(
                        "mehfil-draft-" + user,
                        JSON.stringify(data),
                      );
                    }
                  } catch {
                    setNotice(
                      "Photo draft could not be saved. Keep this page open.",
                    );
                  }
                }}
              />
              <input type="hidden" name="photo" value={createPhoto} />
              <CityPicker
                label="Gathering city"
                name="city"
                required
                value={createCity}
                onChange={(value) => {
                  setCreateCity(value);
                  try {
                    if (createForm.current) {
                      const data = Object.fromEntries(
                        new FormData(createForm.current).entries(),
                      );
                      data.city = value;
                      localStorage.setItem(
                        "mehfil-draft-" + user,
                        JSON.stringify(data),
                      );
                    }
                  } catch {
                    setNotice("City draft could not be saved.");
                  }
                }}
              />
              <label>
                Gathering name
                <input name="title" required maxLength={90} />
              </label>
              <div className="form-grid">
                <label>
                  Category
                  <select name="category">
                    {categories.slice(1).map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Neighbourhood
                  <input
                    name="area"
                    required
                    maxLength={60}
                    placeholder="Neighbourhood"
                  />
                </label>
                <label>
                  Date
                  <input type="date" name="date" min="2026-10-29" required />
                </label>
                <label>
                  Capacity
                  <input
                    type="number"
                    name="capacity"
                    min={2}
                    max={20}
                    defaultValue={8}
                    required
                  />
                </label>
                <label>
                  Starts (IST)
                  <input type="time" name="time" required />
                </label>
                <label>
                  Ends (IST)
                  <input type="time" name="end" required />
                </label>
              </div>
              <label>
                The plan
                <textarea name="description" required maxLength={1200} />
              </label>
              <label>
                Meeting address
                <input
                  name="address"
                  required
                  maxLength={150}
                  placeholder="Enter the meeting place"
                />
              </label>
              <fieldset className="host-conditions">
                <legend>Who can join</legend>
                <label>
                  Joining mode
                  <select name="joinMode" defaultValue="approval">
                    <option value="approval">Host approves</option>
                    <option value="open">Open to all</option>
                  </select>
                </label>
                <label>
                  Age group
                  <select name="minAge" defaultValue="0">
                    <option value="0">All ages</option>
                    <option value="18">18+ only</option>
                    <option value="21">21+ only</option>
                  </select>
                </label>
                <div className="form-grid">
                  {[
                    ["studentsOnly", "Students only"],
                    ["womenOnly", "Women only"],
                    ["profileRequired", "Completed profile required"],
                    ["friendsWelcome", "Friends welcome"],
                  ].map(([name, label]) => (
                    <label key={name}>
                      {label}
                      <select name={name} defaultValue="no">
                        <option value="no">No</option>
                        <option value="yes">Yes</option>
                      </select>
                    </label>
                  ))}
                </div>
                <label>
                  Joining note <small>(optional)</small>
                  <textarea
                    name="conditionNote"
                    maxLength={500}
                    placeholder="Anything guests should know or respond to"
                  />
                </label>
                <small>
                  Age and eligibility are self-declared. A completed profile is
                  not identity verification. Friends request their own places.
                  Group size uses the capacity above.
                </small>
              </fieldset>
              <label>
                House rules
                <textarea name="rules" required maxLength={800} />
              </label>

              <div className="inline-actions">
                <button className="primary">Create locally</button>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    if (confirm("Discard your saved gathering draft?")) {
                      try {
                        localStorage.removeItem("mehfil-draft-" + user);
                        createForm.current?.reset();
                        setCreatePricing("free");
                        setCreatePrice("");
                        setCreateIncludes("");
                        setCreatePhoto("");
                        setNotice("Draft discarded.");
                      } catch {
                        setNotice(
                          "Could not discard the saved draft. Try again when browser storage is available.",
                        );
                      }
                    }
                  }}
                >
                  Discard draft
                </button>
              </div>
            </form>
          </>
        )}
        {["room", "pass", "scanner", "reviews"].includes(displayView) && (
          <>
            <button
              className="back"
              onClick={() => go(event.host === user ? "dashboard" : "plans")}
            >
              ← Your gatherings
            </button>
            <section className="page-heading private-heading">
              <p className="eyebrow">
                {event.area.toUpperCase()} ·{" "}
                {dateLabel(event.date).toUpperCase()}
              </p>
              <h1>{event.title}</h1>
              <p>
                {displayView === "room"
                  ? "Plan with the group."
                  : displayView === "pass"
                    ? "Show this pass when you arrive."
                    : displayView === "scanner"
                      ? "Scan an approved guest’s pass."
                      : "How was the gathering?"}
              </p>
            </section>
            {!!event.priceInr && access && (
              <p className="collection-status">
                {priceLabel(event)} per person · Pay the host at the venue. No
                online payment collected.
                {event.includes && ` Includes: ${event.includes}.`}
              </p>
            )}
            {displayView === "room" && access && (
              <div className="room-share">
                <button
                  className="secondary"
                  onClick={() => shareGathering("room")}
                >
                  Share room
                </button>
                <small>Only the host and approved guests can enter.</small>
                {!seed.events.some((e) => e.id === event.id) && (
                  <small>
                    This link only opens where this gathering is already saved.
                  </small>
                )}
              </div>
            )}
            <div className="room-tabs">
              {[
                "room",
                "pass",
                ...(event.host === user ? ["scanner"] : []),
                "reviews",
              ].map((v) => (
                <button
                  key={v}
                  className={displayView === v ? "selected" : ""}
                  onClick={() => go(v)}
                >
                  {v === "room"
                    ? "Event room"
                    : v === "pass"
                      ? "Entry pass"
                      : v === "scanner"
                        ? "Door check-in"
                        : "Feedback"}
                </button>
              ))}
            </div>
            {!access ? (
              <div className="empty">
                <h2>This room is private.</h2>
                <p>Only the host and approved guests can enter.</p>
                <button onClick={() => go("event")}>View gathering</button>
              </div>
            ) : (
              <>
                {["room", "reviews"].includes(displayView) && (
                  <details className="demo-controls">
                    <summary>
                      Gathering timeline ·{" "}
                      {clock === "before"
                        ? "Before the gathering"
                        : clock === "during"
                          ? "Gathering day"
                          : "After the gathering"}
                    </summary>
                    <div className="simulation">
                      <label htmlFor="clock">Gathering timeline</label>
                      <select
                        id="clock"
                        value={clock}
                        onChange={(e) => setClock(e.target.value)}
                      >
                        <option value="before">Before gathering day</option>
                        <option value="during">
                          Gathering day · Address window open
                        </option>
                        <option value="after">
                          Gathering ended · Feedback open
                        </option>
                      </select>
                      <small>
                        Preview arrival details for each part of the gathering.
                      </small>
                    </div>
                  </details>
                )}
                {displayView === "room" && (
                  <div className="arrival-strip">
                    <div>
                      <span className="eyebrow">WHEN</span>
                      <strong>
                        {dateLabel(event.date)} · {timeLabel(event.time)}-
                        {timeLabel(event.end)} IST
                      </strong>
                    </div>
                    <div>
                      <span className="eyebrow">WHERE</span>
                      <strong>
                        {event.area} ·{" "}
                        {clock === "during"
                          ? "Meeting address"
                          : "Exact address hidden"}
                      </strong>
                    </div>
                    {mine?.status === "approved" && (
                      <button className="primary" onClick={() => go("pass")}>
                        {mine.checkedIn ? "View used pass" : "Show entry pass"}
                      </button>
                    )}
                  </div>
                )}
                {displayView === "room" && (
                  <div className="room-layout">
                    <section className="conversation">
                      <h2>Group conversation</h2>
                      {s.messages
                        .filter((m) => m.eventId === event.id)
                        .map((m) => (
                          <div className="message" key={m.id}>
                            <strong>
                              {auth.profiles.find((p) => p.id === m.user)
                                ?.name || m.user}
                              {m.user === event.host
                                ? " · Host"
                                : m.user === user
                                  ? " · You"
                                  : ""}
                            </strong>
                            <p>{m.text}</p>
                          </div>
                        ))}
                      <form
                        className="compose"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const form = e.currentTarget,
                            f = new FormData(form),
                            text = String(f.get("message")).trim();
                          if (!text) return;
                          if (!roomAccess(s, event.id, user)) {
                            setNotice("Room access removed.");
                            return;
                          }
                          const saved = update(
                            () => ({
                              ...s,
                              messages: [
                                ...s.messages,
                                {
                                  id: crypto.randomUUID(),
                                  eventId: event.id,
                                  user,
                                  text,
                                },
                              ],
                            }),
                            "",
                          );
                          if (saved) form.reset();
                        }}
                      >
                        <label className="sr" htmlFor="message">
                          Message to the room
                        </label>
                        <input
                          id="message"
                          name="message"
                          placeholder="Say hello to the room…"
                          required
                          maxLength={1000}
                        />
                        <button className="primary">Send</button>
                      </form>
                      <small>
                        Local messages only, shared across tabs on this browser.
                        No server or live chat.
                      </small>
                    </section>
                    <aside className="room-aside">
                      <h2>Address & arrival</h2>
                      {clock === "during" ? (
                        <p>{event.address}</p>
                      ) : (
                        <p>
                          Exact address is hidden{" "}
                          {clock === "after"
                            ? "after the gathering"
                            : "until the gathering day"}
                          .
                        </p>
                      )}
                      <hr />
                      <h3>House rules</h3>
                      <p>{event.rules}</p>
                    </aside>
                  </div>
                )}
                {displayView === "pass" &&
                  (mine?.status === "approved" ? (
                    <section
                      className={`pass-panel ticket-surface ${mine.checkedIn ? "ticket-used" : ""}`}
                    >
                      <div className="ticket-event">
                        <div className="ticket-photo">
                          <Art kind={event.symbol} event={event} />
                        </div>
                        <div>
                          <span>MEHFIL ENTRY</span>
                          <strong>{event.title}</strong>
                          <small>
                            {event.area}
                            {event.city ? `, ${event.city}` : ""}
                          </small>
                        </div>
                      </div>
                      <p className="eyebrow">
                        ENTRY PASS · {mine.checkedIn ? "USED" : "APPROVED"}
                      </p>
                      <h2>Your entry pass</h2>
                      <p className="pass-name">
                        {profile?.name} ·{" "}
                        {mine.checkedIn
                          ? "Already checked in"
                          : "Approved guest"}
                      </p>
                      {mine.checkedIn ? (
                        <div className="used-pass">
                          ✓ Checked in
                          <p>
                            This pass has been used. It cannot admit another
                            person.
                          </p>
                        </div>
                      ) : (
                        qr && (
                          <img
                            src={qr}
                            width={240}
                            height={240}
                            alt="Entry QR code"
                          />
                        )
                      )}
                      <p>
                        {event.title}
                        <br />
                        {dateLabel(event.date)} · {timeLabel(event.time)} IST
                      </p>
                      {!mine.checkedIn && (
                        <details>
                          <summary>Show entry code for manual check-in</summary>
                          <code>{mine.token}</code>
                        </details>
                      )}
                      <button
                        className="text-button"
                        onClick={() => go("room")}
                      >
                        Open group conversation
                      </button>
                      <p className="ticket-help">
                        {mine.checkedIn
                          ? "Checked in."
                          : "Show this QR to your host."}
                      </p>
                    </section>
                  ) : (
                    <div className="empty">
                      <h2>Hosts do not need an entry pass.</h2>
                      <p>
                        Use Profile to sign in as an approved guest, or open
                        Door check-in to welcome guests.
                      </p>
                    </div>
                  ))}
                {displayView === "scanner" &&
                  (event.host === user ? (
                    <section className="scanner-panel">
                      <h2>Scan a guest's QR</h2>
                      <p>
                        Scan an entry pass or enter its code. Removed and used
                        passes are rejected.
                      </p>
                      <p className="verification-note">
                        Guest requests and passes must be available on this
                        device.
                      </p>
                      {camera ? (
                        <>
                          <video
                            ref={video}
                            playsInline
                            muted
                            aria-label="Guest QR camera preview"
                          />
                          <p role="status">
                            When the camera opens, hold the guest's entire QR
                            inside the preview.
                          </p>
                          <button
                            className="secondary"
                            onClick={() => setCamera(false)}
                          >
                            Stop camera
                          </button>
                        </>
                      ) : (
                        <button
                          className="primary"
                          onClick={() => setCamera(true)}
                        >
                          Open camera scanner
                        </button>
                      )}
                      <h3>No camera? Use an entry code.</h3>
                      <p>The guest can find it under their QR pass.</p>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          scan(
                            String(new FormData(e.currentTarget).get("token")),
                          );
                        }}
                      >
                        <label>
                          Entry code
                          <input name="token" required autoComplete="off" />
                        </label>
                        <button className="secondary">
                          Validate & check in
                        </button>
                      </form>
                    </section>
                  ) : (
                    <p>Only the host can check guests in.</p>
                  ))}
                {displayView === "reviews" &&
                  (clock !== "after" ? (
                    <div className="empty">
                      <h2>Feedback opens after the gathering.</h2>
                      <p>
                        Feedback opens after the gathering, for checked-in
                        guests and their host.
                      </p>
                    </div>
                  ) : (
                    <section className="reviews-panel">
                      <h2>Leave feedback</h2>
                      <p>
                        Only checked-in pairs can review. Reviews remain hidden
                        until both submit.
                      </p>
                      {s.requests
                        .filter(
                          (r) =>
                            r.eventId === event.id &&
                            r.checkedIn &&
                            r.status === "approved" &&
                            (event.host === user || r.user === user),
                        )
                        .map((r) => {
                          const to = event.host === user ? r.user : event.host,
                            recipientName =
                              auth.profiles.find((p) => p.id === to)?.name ||
                              to,
                            own = s.reviews.find(
                              (a) =>
                                a.eventId === event.id &&
                                a.from === user &&
                                a.to === to,
                            ),
                            other = s.reviews.find(
                              (a) =>
                                a.eventId === event.id &&
                                a.from === to &&
                                a.to === user,
                            );
                          return (
                            <div className="review-pair" key={r.id}>
                              <h3>{recipientName}</h3>
                              {own ? (
                                <p>
                                  {other
                                    ? `Both reviews are in. You gave ${own.rating}/5. ${recipientName} gave ${other.rating}/5. ${other.tags.join(", ")}`
                                    : "Your review is saved and hidden until they submit."}
                                </p>
                              ) : (
                                <form
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    const f = new FormData(e.currentTarget);
                                    update(
                                      (st) =>
                                        addReview(st, {
                                          eventId: event.id,
                                          from: user,
                                          to,
                                          rating: Number(f.get("rating")),
                                          tags: f.getAll("tags").map(String),
                                        }),
                                      "Feedback saved. It stays blind until both people submit.",
                                    );
                                  }}
                                >
                                  <label>
                                    Rating
                                    <select
                                      name="rating"
                                      required
                                      defaultValue=""
                                    >
                                      <option value="" disabled>
                                        Choose your rating
                                      </option>
                                      {[5, 4, 3, 2, 1].map((n) => (
                                        <option key={n} value={n}>
                                          {n} {n === 1 ? "star" : "stars"}
                                        </option>
                                      ))}
                                    </select>
                                  </label>
                                  <fieldset>
                                    <legend>What stood out? (optional)</legend>
                                    {reviewTags.map((t) => (
                                      <label className="check" key={t}>
                                        <input
                                          name="tags"
                                          type="checkbox"
                                          value={t}
                                        />
                                        {t}
                                      </label>
                                    ))}
                                  </fieldset>
                                  <button className="primary">
                                    Submit feedback
                                  </button>
                                </form>
                              )}
                            </div>
                          );
                        })}
                      {!s.requests.some(
                        (r) =>
                          r.eventId === event.id &&
                          r.checkedIn &&
                          r.status === "approved" &&
                          (event.host === user || r.user === user),
                      ) && (
                        <p>
                          No eligible attendance yet. Ask the host to check in
                          your pass first.
                        </p>
                      )}
                    </section>
                  ))}
              </>
            )}
          </>
        )}
      </main>
      <footer>
        <button className="wordmark" onClick={() => go("discover")}>
          mehfil<span>✳</span>
        </button>
        <a href="https://www.geonames.org/">City data: GeoNames</a>
        <details className="photo-credits">
          <summary>Photo credits</summary>
          <p>
            Reference images from India, not the actual venues or guests.
            Cropped and resized.
          </p>
          <a href="https://commons.wikimedia.org/wiki/File:Carrom_by_night%2C_Mumbai.jpg">
            Carrom, Mumbai: Madhav Pai
          </a>
          {" · "}
          <a href="https://creativecommons.org/licenses/by/2.0/">CC BY 2.0</a>
          <br />
          <a href="https://www.pexels.com/photo/tea-on-clay-cups-11413997/">
            Chai, Agra: Amit Sharma
          </a>
          {" · "}
          <a href="https://www.pexels.com/license/">Pexels licence</a>
          <br />
          <a href="https://commons.wikimedia.org/wiki/File:Lalbagh_botanical_garden_20200112_081618.jpg">
            Garden, Bengaluru: Amol.Gaitonde
          </a>
          {" · "}
          <a href="https://creativecommons.org/licenses/by-sa/4.0/">
            CC BY-SA 4.0
          </a>
          {Object.values(punePhotos).map((photo) => (
            <p key={photo.file}>
              <a href={photo.url}>
                {photo.file.replace("pune-", "")}: {photo.author}
              </a>
              {" · "}
              <a href={photo.licenseUrl}>{photo.license}</a> · Cropped/resized
            </p>
          ))}
        </details>
        <p>
          <br />
          <small>Small gatherings across India.</small>
        </p>
        <button
          className="text-button"
          onClick={() => {
            if (
              confirm("Reset all requests, messages and events on this device?")
            ) {
              try {
                localStorage.removeItem(KEY);
                localStorage.removeItem(AUTH_KEY);
                for (const key of Object.keys(localStorage))
                  if (key.startsWith("mehfil-draft-"))
                    localStorage.removeItem(key);
              } catch {
                setNotice(
                  "Could not clear all saved activity. Reset did not finish. Try again when browser storage is available.",
                );
                return;
              }
              setS(structuredClone(seed));
              setAuth(structuredClone(initialAuth));
              setClock("before");
              setFilter("All gatherings");
              setArea("Every neighbourhood");
              setQuery("");
              setDateFilter("");
              setQueueFilter("pending");
              returnToEvent.current = null;
              returnToHosting.current = false;
              go("discover", "sunday-table", "guest");
              setNotice("Activity reset.");
            }
          }}
        >
          Reset activity ↺
        </button>
      </footer>
    </>
  );
}

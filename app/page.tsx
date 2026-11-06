"use client";
import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import jsQR from "jsqr";

import type { Event, State } from "@/types";
import type { Point } from "@/types/location";
import { AUTH_KEY, type DemoAuth, initialAuth, parseAuth } from "@/lib/auth";
import { checkConditions } from "@/lib/conditions";
import { findCity, cityValue, sameCity } from "@/lib/cities";
import { gatheringDistance } from "@/lib/location";
import { gatheringLink } from "@/lib/sharing";
import {
  seed,
  applyRequest,
  cancelRequest,
  decide,
  roomAccess,
  checkIn,
  addReview,
  createEvent,
  parseState,
  validateActivitySize,
} from "@/lib/domain";

import {
  fetchStateFromDb,
  publishEventToDb,
  sendRsvpToDb,
  cancelRsvpInDb,
  updateRequestStatusInDb,
  sendMessageToDb,
  submitReviewToDb,
  processPaymentToDb,
} from "@/lib/api/client";

import {
  Header,
  Footer,
  DiscoveryFeed,
  GatheringDetails,
  PaymentCheckout,
  NotificationsView,
  MyGatheringsView,
  HostDashboard,
  CreateGathering,
  DemoAccount,
  PrivateRoomLayout,
  GatheringRoom,
  EntryPass,
  QRScanner,
  ReviewsPanel,
  DemoTimelineControl,
  HostKycModal,
} from "@/components";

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

export default function App() {
  const [createCity, setCreateCity] = useState("");
  const [createPricing, setCreatePricing] = useState("free");
  const [createPrice, setCreatePrice] = useState("");
  const [createIncludes, setCreateIncludes] = useState("");
  const [createPhoto, setCreatePhoto] = useState("");
  const [radius, setRadius] = useState("50");
  const [position, setPosition] = useState<Point | null>(null);
  const [locationStatus, setLocationStatus] = useState("idle");
  const [showKycModal, setShowKycModal] = useState(false);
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
  const [auth, setAuth] = useState<DemoAuth>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem(AUTH_KEY);
        if (saved) return parseAuth(saved);
      } catch { }
    }
    return initialAuth;
  });
  const [s, setS] = useState<State>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem(KEY);
        if (saved) return parseState(saved);
      } catch { }
    }
    return seed;
  }),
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

    // Sync latest gatherings & passes directly from the Database
    fetchStateFromDb()
      .then((dbState) => {
        if (dbState && dbState.events && dbState.events.length > 0) {
          setS(dbState);
        }
      })
      .catch(() => {
        // Keeps local cache if database is currently unreachable
      });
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
          "payment",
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
    "payment",
  ].includes(view);
  const displayView =
    (protectedView && !profile) ||
      (["create", "dashboard", "scanner"].includes(view) &&
        !profile?.hostVerified)
      ? "account"
      : ready &&
        ["event", "payment", "room", "pass", "scanner", "reviews", "dashboard"].includes(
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
    window.scrollTo(0, 0);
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
    payment: `Checkout · ${event.title}`,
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
    document.title = `${titles[displayView] || "Mehfil"} | Mehfil`;
  }, [displayView, titles[displayView]]);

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
      <Header
        city={city}
        onChooseCity={chooseManualCity}
        onLocate={locate}
        locationStatus={locationStatus}
        position={position}
        displayView={displayView}
        mode={mode}
        profile={profile}
        hostAllowed={hostAllowed}
        user={user}
        state={s}
        notice={notice}
        onDismissNotice={() => setNotice("")}
        onGo={go}
        onSwitchMode={() => {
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
        onHostClick={() => {
          if (!profile) {
            returnToHosting.current = true;
            go("account");
            setNotice("Sign in to host a gathering on Mehfil.");
            return;
          }
          if (!hostAllowed) {
            setShowKycModal(true);
            return;
          }
          setMode("host");
          go("create", undefined, "host");
        }}
      />
      <HostKycModal
        isOpen={showKycModal}
        onClose={() => setShowKycModal(false)}
        profile={profile || null}
        auth={auth}
        onUpdateAuth={setAuth}
        onSuccess={() => {
          setShowKycModal(false);
          setMode("host");
          go("create", undefined, "host");
        }}
        onError={setNotice}
      />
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
          <div className="empty">
            <h2>Gathering not found.</h2>
            <p>
              This gathering was cancelled or removed, or the link has expired.
            </p>
            <button className="primary" onClick={() => go("discover")}>
              Browse all gatherings
            </button>
          </div>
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
        {displayView === "notifications" && (
          <NotificationsView state={s} user={user} auth={auth} onGo={go} />
        )}
        {displayView === "discover" && (
          <DiscoveryFeed
            state={s}
            user={user}
            auth={auth}
            position={position}
            radius={radius}
            locationStatus={locationStatus}
            filter={filter}
            area={area}
            dateFilter={dateFilter}
            query={query}
            city={city}
            categories={categories}
            visible={visible}
            onSetRadius={setRadius}
            onSetFilter={setFilter}
            onSetArea={setArea}
            onSetDateFilter={setDateFilter}
            onSetQuery={setQuery}
            onClearFilters={() => {
              chooseManualCity("");
              setFilter("All gatherings");
              setCity("");
              setArea("Every neighbourhood");
              setQuery("");
              setDateFilter("");
            }}
            onGo={go}
            onUpdateAuth={setAuth}
            onError={setNotice}
            onLocate={locate}
          />
        )}
        {displayView === "event" && (
          <GatheringDetails
            event={event}
            user={user}
            mine={mine}
            profile={profile}
            state={s}
            auth={auth}
            onGo={go}
            onShare={shareGathering}
            onCancelRequest={(requestId) => {
              cancelRsvpInDb(event.id, user).catch(() => { });
              update(
                (st) => cancelRequest(st, requestId || mine?.id || "", user),
                "Request cancelled.",
              );
            }}
            onApplyRequest={(note, answers) => {
              try {
                checkConditions(event, answers);
              } catch (error) {
                setNotice((error as Error).message);
                return;
              }
              const responses = [
                answers.age ? `Age: ${answers.age} (self-declared)` : "",
                answers.student === "yes" ? "Student (self-declared)" : "",
                answers.woman === "yes" ? "Woman (self-declared)" : "",
                answers.response
                  ? `Host note response: ${answers.response}`
                  : "",
              ]
                .filter(Boolean)
                .join("; ");
              const combinedNote = [note || "No introduction added.", responses]
                .filter(Boolean)
                .join("\n");
              sendRsvpToDb(event.id, {
                userId: user,
                note: combinedNote,
                gender: answers.woman === "yes" ? "female" : "prefer_not_to_say",
              }).catch(() => { });
              update(
                (st) =>
                  applyRequest(
                    st,
                    event.id,
                    user,
                    combinedNote,
                    crypto.randomUUID(),
                    crypto.randomUUID(),
                    answers,
                  ),
                event.joinMode === "open"
                  ? "You're in. Open the room for your pass and plan."
                  : "Join request sent. The host will review it.",
              );
            }}
            onNeedSignIn={() => {
              returnToEvent.current = event.id;
              go("account");
              setNotice("Sign in to request a place.");
            }}
          />
        )}
        {displayView === "payment" && (
          <PaymentCheckout
            event={event}
            user={user}
            profile={profile}
            mine={mine}
            onGo={go}
            onBack={() => go("event", event.id)}
            onConfirmPayment={async (details) => {
              const { paymentMethod, paymentId, amount, note, gender } = details;
              processPaymentToDb({
                eventId: event.id,
                userId: user,
                amount,
                paymentMethod,
                paymentId,
                gender,
                note,
              }).catch(() => { });

              update((st) => {
                const existingReq = st.requests.find(
                  (r) =>
                    r.eventId === event.id &&
                    r.user === user &&
                    r.status !== "cancelled",
                );
                if (existingReq) {
                  return {
                    ...st,
                    requests: st.requests.map((r) =>
                      r.id === existingReq.id
                        ? {
                          ...r,
                          paymentStatus:
                            paymentMethod === "venue"
                              ? "pay-at-venue"
                              : "paid",
                          paymentMethod,
                          paymentId,
                          paidAmount: amount,
                          paidAt: new Date().toISOString(),
                        }
                        : r,
                    ),
                  };
                } else {
                  return applyRequest(
                    st,
                    event.id,
                    user,
                    note || "No introduction added.",
                    crypto.randomUUID(),
                    crypto.randomUUID(),
                    { gender },
                    {
                      paymentStatus:
                        paymentMethod === "venue" ? "pay-at-venue" : "paid",
                      paymentMethod,
                      paymentId,
                      paidAmount: amount,
                      paidAt: new Date().toISOString(),
                    },
                  );
                }
              }, paymentMethod === "venue" ? "Spot reserved! Pay host at the venue." : "Payment verified! Your spot is confirmed.");
            }}
          />
        )}
        {displayView === "plans" && (
          <MyGatheringsView state={s} user={user} onGo={go} />
        )}
        {displayView === "dashboard" && (
          <HostDashboard
            event={event}
            user={user}
            profile={profile}
            state={s}
            auth={auth}
            queueFilter={queueFilter}
            onSetQueueFilter={setQueueFilter}
            onGo={go}
            onApprove={(requestId) => {
              updateRequestStatusInDb(requestId, "approved").catch(() => { });
              update(
                (st) => decide(st, requestId, user, "approved"),
                "Guest approved. Room and entry pass are now available.",
              );
            }}
            onDecline={(requestId) => {
              updateRequestStatusInDb(requestId, "declined").catch(() => { });
              update(
                (st) => decide(st, requestId, user, "declined"),
                "Request declined.",
              );
            }}
            onRemove={(requestId) => {
              updateRequestStatusInDb(requestId, "removed").catch(() => { });
              update(
                (st) => decide(st, requestId, user, "removed"),
                "Access removed. The pass and room are now blocked.",
              );
            }}
          />
        )}
        {displayView === "create" && (
          <CreateGathering
            categories={categories}
            user={user}
            createFormRef={createForm}
            createPricing={createPricing}
            createPrice={createPrice}
            createIncludes={createIncludes}
            createPhoto={createPhoto}
            createCity={createCity}
            onSetCreatePricing={setCreatePricing}
            onSetCreatePrice={setCreatePrice}
            onSetCreateIncludes={setCreateIncludes}
            onSetCreatePhoto={(value) => {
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
                setNotice("Photo draft could not be saved. Keep this page open.");
              }
            }}
            onSetCreateCity={(value) => {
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
            onFormChange={(e) => {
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
                  f.get("pricing") === "paid"
                    ? Number(f.get("priceInr"))
                    : 0,
                includes: String(f.get("includes") || "").trim(),
                rules:
                  "Alcohol-free. " +
                  (f.get("pricing") === "paid"
                    ? `Host collects Rs ${f.get("priceInr")} at the venue. `
                    : "Free entry. ") +
                  rules,
                adultsOnly: Number(f.get("minAge")) >= 18,
                joinMode:
                  f.get("joinMode") === "open" ? "open" : "approval",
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
              publishEventToDb(created)
                .then((res) => {
                  if (res.success) {
                    setNotice("Gathering created and saved to database.");
                  }
                })
                .catch(() => { });
              try {
                localStorage.removeItem("mehfil-draft-" + user);
              } catch { }
              go("dashboard", created.id, "host");
              setNotice("Gathering published and saved to database.");
            }}
            onDiscardDraft={() => {
              if (
                confirm(
                  "Discard your saved gathering draft? This cannot be undone.",
                )
              ) {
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
            onGo={go}
          />
        )}
        {["room", "pass", "scanner", "reviews"].includes(displayView) && (
          <PrivateRoomLayout
            event={event}
            user={user}
            access={access}
            displayView={displayView}
            onGo={go}
            onShareRoom={() => shareGathering("room")}
          >
            {["room", "reviews"].includes(displayView) && (
              <DemoTimelineControl
                clock={clock}
                onChangeClock={setClock}
              />
            )}
            {displayView === "room" && (
              <GatheringRoom
                event={event}
                user={user}
                mine={mine}
                clock={clock}
                state={s}
                auth={auth}
                onGo={go}
                onSendMessage={(text) => {
                  sendMessageToDb(event.id, { user, text }).catch(() => { });
                  return update(
                    (st) => ({
                      ...st,
                      messages: [
                        ...st.messages,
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
                }}
              />
            )}
            {displayView === "pass" && (
              <EntryPass
                event={event}
                request={mine}
                profile={profile}
                qr={qr}
                onGo={go}
              />
            )}
            {displayView === "scanner" && (
              <QRScanner
                event={event}
                user={user}
                camera={camera}
                videoRef={video}
                onToggleCamera={setCamera}
                onScanToken={scan}
              />
            )}
            {displayView === "reviews" && (
              <ReviewsPanel
                event={event}
                user={user}
                clock={clock}
                state={s}
                auth={auth}
                onSubmitReview={(to, rating, tags) => {
                  submitReviewToDb(event.id, { from: user, to, rating, tags }).catch(() => { });
                  update(
                    (st) =>
                      addReview(st, {
                        eventId: event.id,
                        from: user,
                        to,
                        rating,
                        tags,
                      }),
                    "Feedback saved. It stays blind until both people submit.",
                  );
                }}
              />
            )}
          </PrivateRoomLayout>
        )}
      </main>
      <Footer
        onGo={go}
        onReset={() => {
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
      />
    </>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import jsQR from "jsqr";
import type { DemoProfile } from "@/types/auth";
import type { Event, Message, Review, State } from "@/types/domain";
import { liveAuth, livePost, liveRequest } from "@/lib/api/live";
import { dateLabel, timeLabel } from "@/components/layout/formatters";
import Art from "@/components/layout/Art";

const emptyState: State = { events: [], requests: [], messages: [], reviews: [], reports: [] };
const categories = ["Board games", "Music", "Outdoors", "Study & coding", "Sports", "Chess"];
type View = "discover" | "event" | "plans" | "host" | "create" | "room" | "pass" | "checkin" | "reviews" | "profile";
type MessagePage = { items: Message[]; nextCursor: string | null };

function mergeMessages(current: Message[], incoming: Message[]) {
  return [...new Map([...current, ...incoming].map((message) => [message.id, message])).values()]
    .sort((a, b) => (a.createdAt || "").localeCompare(b.createdAt || "") || a.id.localeCompare(b.id));
}

function initialRoute(): { view: View; id: string } {
  if (typeof window === "undefined") return { view: "discover", id: "" };
  const params = new URLSearchParams(window.location.hash.slice(1));
  const view = params.get("view") || "discover";
  return {
    view: (["discover", "event", "plans", "host", "create", "room", "pass", "checkin", "reviews", "profile"]
      .includes(view) ? view : "discover") as View,
    id: params.get("event") || "",
  };
}

export default function LiveApp() {
  const [route, setRoute] = useState(initialRoute);
  const [state, setState] = useState<State>(emptyState);
  const [profile, setProfile] = useState<DemoProfile | null>(null);
  const [hostApplication, setHostApplication] = useState<{ status: string } | null>(null);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState("");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [city, setCity] = useState("");
  const [quota, setQuota] = useState<{ totalCapacity: number; totalTaken: number; availableSpots: number } | null>(null);
  const [passQr, setPassQr] = useState("");
  const [reviews, setReviews] = useState<Review[]>([]);
  const [roomMessages, setRoomMessages] = useState<Message[]>([]);
  const [roomCursor, setRoomCursor] = useState<string | null>(null);
  const [camera, setCamera] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const frameRef = useRef(0);

  const reload = useCallback(async () => {
    const client = liveAuth();
    const { data: { session } } = await client.auth.getSession();
    const [nextState, nextProfile, nextApplication] = await Promise.all([
      liveRequest<State>("/state"),
      session ? liveRequest<DemoProfile>("/users/me") : Promise.resolve(null),
      session ? liveRequest<{ status: string } | null>("/host/application") : Promise.resolve(null),
    ]);
    setState(nextState);
    setProfile(nextProfile);
    setHostApplication(nextApplication);
  }, []);

  useEffect(() => {
    reload().catch((error) => setNotice((error as Error).message)).finally(() => setReady(true));
    const onHash = () => setRoute(initialRoute());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [reload]);

  const go = (view: View, id = route.id) => {
    setRoute({ view, id });
    window.location.hash = new URLSearchParams({ view, event: id }).toString();
    window.scrollTo(0, 0);
  };

  const run = async (operation: () => Promise<unknown>, message: string) => {
    setBusy(true);
    setNotice("");
    try {
      await operation();
      await reload();
      setNotice(message);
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
  const hasRoom = isHost || mine?.status === "approved";
  const myEvents = state.events.filter((e) => e.host === userId);
  const myRequests = state.requests.filter((r) => r.user === userId);
  const todayParts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const todayPart = (type: string) => todayParts.find((part) => part.type === type)!.value;
  const today = `${todayPart("year")}-${todayPart("month")}-${todayPart("day")}`;
  const discover = state.events.filter((e) => e.date >= today && (!city || e.city?.toLowerCase().includes(city.toLowerCase())));

  useEffect(() => {
    if (route.view !== "room" || !route.id || !hasRoom) return;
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
      setOtpSent(false);
      setOtp("");
      setNotice("Signed in. Complete your profile before reserving a place.");
    } catch (error) { setNotice((error as Error).message); }
    finally { setBusy(false); }
  };

  if (!ready) return <main className="live-app"><p>Loading gatherings…</p></main>;

  return (
    <>
      <header className="live-header">
        <button className="wordmark" onClick={() => go("discover")}>mehfil<span className="flower-glyph">✳</span></button>
        <nav aria-label="Main navigation">
          <button onClick={() => go("discover")}>Discover</button>
          <button onClick={() => go("plans")}>My gatherings</button>
          <button onClick={() => go("host")}>Host studio</button>
          <button onClick={() => go("profile")}>{profile ? profile.name : "Sign in"}</button>
        </nav>
      </header>
      <main id="main-content" className="live-app" tabIndex={-1}>
        {notice && <p className="live-notice" role="status">{notice}</p>}

        {route.view === "discover" && <>
          <section className="page-heading"><p className="eyebrow">MEHFIL</p><h1>Find your next gathering.</h1><p>Small, free gatherings across India.</p></section>
          <label>Filter by city <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="Pune, Bengaluru, Mumbai…" /></label>
          <div className="live-grid">
            {discover.map((item) => <button className="live-event-card" key={item.id} onClick={() => go("event", item.id)}>
              <Art kind={item.symbol} event={item} />
              <span className="eyebrow">{item.category} · {item.city}</span>
              <strong>{item.title}</strong>
              <span>{dateLabel(item.date)} · {timeLabel(item.time)} IST · {item.area}</span>
            </button>)}
          </div>
          {!discover.length && <p>No upcoming gatherings are available in this city yet.</p>}
        </>}

        {route.view === "profile" && <section className="live-panel">
          <h1>{profile ? "Your profile" : "Sign in"}</h1>
          {!profile ? <>
            <p>Use your mobile number to sign in. A real one-time code will be sent by the configured provider.</p>
            <form onSubmit={sendOtp}><label>Mobile number <input inputMode="numeric" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} required /></label><button className="primary" disabled={busy}>Send code</button></form>
            {otpSent && <form onSubmit={verifyOtp}><label>One-time code <input inputMode="numeric" autoComplete="one-time-code" value={otp} onChange={(e) => setOtp(e.target.value)} required /></label><button className="primary" disabled={busy}>Verify and sign in</button></form>}
          </> : <>
            <p>{profile.phone} · {profile.hostVerified ? "Approved host" : "Guest account"}</p>
            <form key={profile.id} onSubmit={(e) => { e.preventDefault(); const form = new FormData(e.currentTarget); run(() => liveRequest("/users/me", { method: "PATCH", body: JSON.stringify(Object.fromEntries(form)) }), "Profile saved."); }}>
              <label>Name <input name="name" defaultValue={profile.name === "New member" ? "" : profile.name} required maxLength={80} /></label>
              <label>Email <input name="email" type="email" defaultValue={profile.email} required maxLength={160} /></label>
              <label>Date of birth <input name="dob" type="date" defaultValue={profile.dob || ""} required /></label>
              <button className="primary" disabled={busy}>Save profile</button>
            </form>
            <button className="secondary" onClick={() => run(async () => { await liveAuth().auth.signOut(); setProfile(null); }, "Signed out.")}>Sign out</button>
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
          {event.status === "cancelled" ? <p>This gathering was cancelled by the host.</p>
            : isHost ? <button className="primary" onClick={() => go("host", event.id)}>Manage guest list</button>
            : mine && mine.status !== "cancelled" ? <>
              <p><strong>Your status:</strong> {mine.status === "approved" ? "Confirmed" : mine.status === "pending" ? "Awaiting host approval" : mine.status === "waitlisted" ? "Waitlisted" : mine.status}</p>
              {mine.status === "approved" && <><button className="primary" onClick={() => go("room", event.id)}>Open room</button><button className="secondary" onClick={() => go("pass", event.id)}>Entry pass</button></>}
              {["approved", "pending", "waitlisted"].includes(mine.status) && !mine.checkedIn && <button className="secondary" disabled={busy} onClick={() => run(() => livePost(`/events/${event.id}/cancel`, {}), "Request cancelled.")}>Cancel request</button>}
            </> : profile ? <form onSubmit={(e) => { e.preventDefault(); const note = String(new FormData(e.currentTarget).get("note")); run(() => livePost(`/events/${event.id}/rsvp`, { note }), "Your reservation status has been updated."); }}>
              <label>Introduction to the host <textarea name="note" maxLength={1000} required defaultValue="I would love to join." /></label>
              <button className="primary" disabled={busy}>{event.joinMode === "approval" ? "Request a place" : "Reserve a place"}</button>
            </form> : <button className="primary" onClick={() => go("profile")}>Sign in to join</button>}
          {profile && <form onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; const reason = String(new FormData(form).get("reason")); run(() => livePost(`/events/${event.id}/reports`, { reason }), "Report submitted for review.").then((saved) => { if (saved) form.reset(); }); }}><details><summary>Report a safety concern</summary><label>What happened? <textarea name="reason" maxLength={2000} required /></label><button className="secondary" disabled={busy}>Submit report</button></details></form>}
        </section> : <p>Gathering not found.</p>)}

        {route.view === "plans" && <section className="live-panel"><h1>My gatherings</h1>
          {!profile && <button className="primary" onClick={() => go("profile")}>Sign in</button>}
          {myRequests.map((request) => { const item = state.events.find((e) => e.id === request.eventId); return item && <button className="live-row" key={request.id} onClick={() => go("event", item.id)}><strong>{item.title}</strong><span>{dateLabel(item.date)} · {request.status}</span></button>; })}
          {profile && !myRequests.length && <p>You have no reservations yet.</p>}
        </section>}

        {route.view === "host" && <section className="live-panel"><h1>Host studio</h1>
          {!profile ? <button className="primary" onClick={() => go("profile")}>Sign in to host</button>
            : !profile.hostVerified ? <>
              <p>Hosting requires a manual trust and venue review. Your application status: <strong>{hostApplication?.status || "not submitted"}</strong>.</p>
              {hostApplication?.status !== "pending" && <form onSubmit={(e) => { e.preventDefault(); const note = String(new FormData(e.currentTarget).get("note")); run(() => livePost("/host/application", { note }), "Application sent for review."); }}><label>Tell us about the gathering and venue you plan to host <textarea name="note" required maxLength={1000}/></label><button className="primary" disabled={busy}>Apply to host</button></form>}
            </>
            : <><button className="primary" onClick={() => go("create")}>Create a gathering</button>
              {myEvents.map((item) => <div className="live-host-event" key={item.id}>
                <h2>{item.title}</h2><p>{dateLabel(item.date)} · {item.area}{item.status === "cancelled" ? " · Cancelled" : ""}</p>
                <button className="secondary" onClick={() => go("event", item.id)}>View event</button>
                {item.status !== "cancelled" && <button className="secondary" onClick={() => go("checkin", item.id)}>Door check-in</button>}
                <button className="secondary" onClick={() => go("room", item.id)}>Room</button>
                {item.status !== "cancelled" && <button className="secondary" disabled={busy} onClick={() => { if (window.confirm("Cancel this gathering and all reservations?")) run(() => livePost(`/events/${item.id}/cancel-event`, {}), "Gathering cancelled."); }}>Cancel gathering</button>}
                <h3>Pending requests</h3>
                {state.requests.filter((r) => r.eventId === item.id && r.status === "pending").map((r) => <div className="live-row" key={r.id}><span>{r.guestName || "Guest"}: {r.note}</span><button disabled={busy} onClick={() => run(() => livePost(`/requests/${r.id}/status`, { status: "approved" }), "Request reviewed.")}>Approve</button><button disabled={busy} onClick={() => run(() => livePost(`/requests/${r.id}/status`, { status: "declined" }), "Request declined.")}>Decline</button></div>)}
                <h3>Confirmed guests</h3>
                {state.requests.filter((r) => r.eventId === item.id && r.status === "approved").map((r) => <div className="live-row" key={r.id}><span>{r.guestName || "Guest"}{r.checkedIn ? " · Checked in" : ""}</span>{!r.checkedIn && <button disabled={busy} onClick={() => run(() => livePost(`/requests/${r.id}/status`, { status: "removed" }), "Guest removed.")}>Remove</button>}</div>)}
                <p>Waitlisted: {state.requests.filter((r) => r.eventId === item.id && r.status === "waitlisted").length}</p>
              </div>)}
              {!myEvents.length && <p>Your first gathering starts here.</p>}
            </>}
        </section>}

        {route.view === "create" && <section className="live-panel"><button className="back" onClick={() => go("host")}>← Host studio</button><h1>Create a free gathering</h1>
          {!profile?.hostVerified ? <p>Host verification is required.</p> : <form onSubmit={(e) => {
            e.preventDefault();
            const form = Object.fromEntries(new FormData(e.currentTarget));
            const payload = { ...form, capacity: Number(form.capacity), priceInr: 0, host: userId,
              id: "server-generated", color: "orange", symbol: form.category === "Music" ? "record" : form.category === "Outdoors" ? "sun" : "dice",
              adultsOnly: false, joinMode: form.joinMode === "open" ? "open" : "approval" };
            let created: Event | null = null;
            run(async () => { created = await livePost<Event>("/events", payload); }, "Gathering published.")
              .then((saved) => { if (saved && created) go("event", created.id); });
          }}>
            <label>Title <input name="title" required maxLength={90} /></label>
            <label>Category <select name="category">{categories.map((name) => <option key={name}>{name}</option>)}</select></label>
            <label>City <input name="city" list="live-cities" required /><datalist id="live-cities"><option value="Pune"/><option value="Bengaluru"/><option value="Mumbai"/><option value="Hyderabad"/><option value="Delhi"/></datalist></label>
            <label>Neighbourhood <input name="area" required maxLength={60} /></label>
            <label>Date <input name="date" type="date" min={today} required /></label>
            <label>Start time <input name="time" type="time" required /></label>
            <label>End time <input name="end" type="time" required /></label>
            <label>Total group size, including you <input name="capacity" type="number" min={2} max={20} defaultValue={8} required /></label>
            <label>Joining <select name="joinMode"><option value="approval">Host approves</option><option value="open">Open to all</option></select></label>
            <label>Description <textarea name="description" required maxLength={1200}/></label>
            <label>House rules <textarea name="rules" required maxLength={1000}/></label>
            <label>Exact address <textarea name="address" required maxLength={200}/></label>
            <p>The address is shared only with approved guests on the gathering day.</p>
            <button className="primary" disabled={busy}>Publish gathering</button>
          </form>}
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
            <form onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; const data = new FormData(form); run(async () => {
              await livePost(`/events/${event.id}/reviews`, { to: data.get("to"), rating: Number(data.get("rating")), tags: [] });
              setReviews(await liveRequest<Review[]>(`/events/${event.id}/reviews`));
            }, "Feedback saved."); }}>
              <label>Review {isHost ? "a checked-in guest" : "your host"}
                <select name="to" required>{isHost
                  ? state.requests.filter((r) => r.eventId === event.id && r.checkedIn).map((r) => <option key={r.id} value={r.user}>{r.guestName || "Guest"}</option>)
                  : <option value={event.host}>Host</option>}</select>
              </label>
              <label>Rating <select name="rating" required>{[5, 4, 3, 2, 1].map((rating) => <option key={rating} value={rating}>{rating} stars</option>)}</select></label>
              <button className="primary" disabled={busy}>Submit feedback</button>
            </form>
          </>}
        </section>}

        {route.view === "pass" && <section className="live-panel"><button className="back" onClick={() => go("room")}>← Room</button>
          {!event || mine?.status !== "approved" ? <p>No active pass is available.</p> : <><h1>Entry pass · {event.title}</h1><p>{profile?.name} · {mine.checkedIn ? "Already checked in" : "Ready for check-in"}</p>{passQr && <img src={passQr} width={240} height={240} alt="Entry QR code"/>}<p>Entry code: <code>{mine.ticketCode || mine.token}</code></p></>}
        </section>}

        {route.view === "checkin" && <section className="live-panel"><button className="back" onClick={() => go("host")}>← Host studio</button>
          {!event || !isHost ? <p>Only the event host can check guests in.</p> : <><h1>Door check-in · {event.title}</h1><p>Check-in opens on the gathering day. Used and removed passes are rejected.</p>
            <form onSubmit={(e) => { e.preventDefault(); const pass = String(new FormData(e.currentTarget).get("pass")); run(() => livePost("/organizer/check-in", { eventId: event.id, qrToken: pass }), "Guest checked in."); }}><label>Entry code <input name="pass" required autoComplete="off"/></label><button className="primary" disabled={busy}>Check in guest</button></form>
            {!camera ? <button className="secondary" onClick={() => setCamera(true)}>Scan QR with camera</button> : <><video ref={videoRef} playsInline muted className="live-video" aria-label="QR camera preview"/><button className="secondary" onClick={() => setCamera(false)}>Stop camera</button></>}
          </>}
        </section>}
      </main>
    </>
  );
}

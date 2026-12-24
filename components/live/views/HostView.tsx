"use client";

import { dateLabel } from "@/lib/formatters";
import { useLive } from "@/components/live/LiveContext";
import { livePost } from "@/lib/api/live";
import { eventHasStarted, profileIsComplete } from "@/lib/live-flow";

export default function HostView() {
  const { state, profile, userId, hostApplication, busy, run, reload, go, goThroughProfile, setNotice, showError, today, nowTime } = useLive();

  if (!profile) {
    return <section className="live-panel"><h1>Host studio</h1><p>Apply to host a free gathering, then manage requests and check-in here.</p><button className="primary" onClick={() => goThroughProfile("host", "")}>Sign in to host</button></section>;
  }
  if (!profileIsComplete(profile)) {
    return <section className="live-panel"><h1>Host studio</h1><div className="live-next-step"><p>Add your name, email, and date of birth before applying to host.</p><button className="primary" onClick={() => goThroughProfile("host", "")}>Complete profile</button></div></section>;
  }
  if (!profile.hostVerified) {
    return <section className="live-panel"><h1>Host studio</h1>
      <div className="live-next-step"><p><strong>1. Apply</strong> with your gathering and venue plan. <strong>2. Our team reviews</strong> the application. <strong>3. Once approved,</strong> you can publish a free gathering.</p><p>Application status: <strong>{hostApplication?.status || "not submitted"}</strong>.</p></div>
      {hostApplication?.status === "pending" && <><p>Your application is waiting for a manual review. We'll update this page once it's decided.</p><button className="secondary" disabled={busy} onClick={() => reload().then(() => setNotice("Status checked.")).catch(showError)}>Check status</button></>}
      {hostApplication?.status === "rejected" && <p>Your previous application was not approved. You can submit a revised plan below.</p>}
      {hostApplication?.status !== "pending" && <form onSubmit={(e) => {
        e.preventDefault();
        const note = String(new FormData(e.currentTarget).get("note"));
        run(() => livePost("/host/application", { note }), "Application sent for review.");
      }}><label>Tell us about the gathering and venue you plan to host <textarea name="note" required maxLength={1000} /></label><button className="primary" disabled={busy}>Apply to host</button></form>}
    </section>;
  }

  const myEvents = state.events.filter((e) => e.host === userId);
  const requestsFor = (eventId: string, status: string) => state.requests.filter((r) => r.eventId === eventId && r.status === status);

  return <section className="live-panel"><h1>Host studio</h1>
    <button className="primary" onClick={() => go("create")}>Create a gathering</button>
    {myEvents.map((item) => {
      const started = eventHasStarted(item.date, item.time, today, nowTime);
      const pending = requestsFor(item.id, "pending");
      const confirmed = requestsFor(item.id, "approved");
      const waitlisted = requestsFor(item.id, "waitlisted");
      return <div className="live-host-event" key={item.id}>
        <h2>{item.title}</h2>
        <p>{dateLabel(item.date)} · {item.area}{item.status === "cancelled" ? " · Cancelled" : ""}</p>
        <p>{confirmed.length} confirmed · {pending.length} awaiting review · {waitlisted.length} waitlisted</p>
        <button className="secondary" onClick={() => go("event", item.id)}>View event</button>
        {item.status !== "cancelled" && item.date === today && <button className="secondary" onClick={() => go("checkin", item.id)}>Door check-in</button>}
        <button className="secondary" onClick={() => go("room", item.id)}>Room</button>
        {item.status !== "cancelled" && !started && <button className="secondary live-danger" disabled={busy} onClick={() => {
          if (window.confirm("Cancel this gathering and all reservations?")) run(() => livePost(`/events/${item.id}/cancel-event`, {}), "Gathering cancelled.");
        }}>Cancel gathering</button>}
        <h3>Pending requests</h3>
        {pending.map((r) => <div className="live-row" key={r.id}>
          <span><strong>{r.guestName || "Guest"}</strong>: {r.note}</span>
          {!started && <div>
            <button className="secondary" disabled={busy} onClick={() => run(() => livePost<{ status: string }>(`/requests/${r.id}/status`, { status: "approved" }),
              (result) => result.status === "waitlisted" ? "The event is full; this guest joined the waitlist." : "Guest approved.")}>Approve</button>
            <button className="secondary" disabled={busy} onClick={() => run(() => livePost(`/requests/${r.id}/status`, { status: "declined" }), "Request declined.")}>Decline</button>
          </div>}
        </div>)}
        <h3>Confirmed guests</h3>
        {confirmed.map((r) => <div className="live-row" key={r.id}>
          <span>{r.guestName || "Guest"}{r.checkedIn ? " · Checked in" : ""}</span>
          {!r.checkedIn && !started && <button className="secondary live-danger" disabled={busy} onClick={() => {
            if (window.confirm(`Remove ${r.guestName || "this guest"} from the gathering?`)) run(() => livePost(`/requests/${r.id}/status`, { status: "removed" }), "Guest removed. The next eligible guest was promoted.");
          }}>Remove</button>}
        </div>)}
        <p>Waitlisted: {waitlisted.length}</p>
      </div>;
    })}
    {!myEvents.length && <p>Your first gathering starts here.</p>}
  </section>;
}

import React from "react";
import type { Event, State, DemoAuth, DemoProfile } from "@/types";
import Art from "@/components/layout/Art";
import { dateLabel, timeLabel, priceLabel } from "@/components/layout/formatters";
import MehfilAvatar from "@/components/avatar/MehfilAvatar";
import { approvedCount, reputation } from "@/lib/domain";

export interface HostDashboardProps {
  event: Event;
  user: string;
  profile?: DemoProfile;
  state: State;
  auth: DemoAuth;
  queueFilter: string;
  onSetQueueFilter: (filter: string) => void;
  onGo: (view: string, eventId?: string, mode?: string) => void;
  onApprove: (requestId: string) => void;
  onDecline: (requestId: string) => void;
  onRemove: (requestId: string) => void;
}

export default function HostDashboard({
  event,
  user,
  profile,
  state,
  auth,
  queueFilter,
  onSetQueueFilter,
  onGo,
  onApprove,
  onDecline,
  onRemove,
}: HostDashboardProps) {
  const isHost = event.host === user;

  return (
    <>
      <section className="page-heading heading-row">
        <div>
          <h1>Your guest list.</h1>
          <p>
            Signed in as {profile?.name}. Review requests and welcome your guests.
          </p>
        </div>
        <button className="primary" onClick={() => onGo("create")}>
          Create a gathering +
        </button>
      </section>

      <label htmlFor="manage">Manage gathering</label>
      <select
        id="manage"
        value={event.id}
        onChange={(e) => onGo("dashboard", e.target.value, "host")}
      >
        {!isHost && (
          <option value={event.id} disabled>
            Choose one of your gatherings
          </option>
        )}
        {state.events
          .filter((e) => e.host === user)
          .map((e) => (
            <option key={e.id} value={e.id}>
              {e.title} · {auth.profiles.find((p) => p.id === e.host)?.name || "Host"}
            </option>
          ))}
      </select>

      {!isHost && (
        <p className="verification-note">
          This gathering belongs to another host. Switch to its host in
          Profile to manage it. You cannot approve their requests.
        </p>
      )}

      {!isHost && (
        <div className="empty">
          <h2>
            {state.events.some((e) => e.host === user)
              ? "Choose your gathering above."
              : "Your first guest list starts here."}
          </h2>
          <p>
            {state.events.some((e) => e.host === user)
              ? "Guest requests are shown only for gatherings you host."
              : "Create your first gathering to welcome guests."}
          </p>
        </div>
      )}

      {isHost && (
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
                <button className="primary" onClick={() => onGo("scanner")}>
                  Scan guest QR
                </button>
                <button className="secondary" onClick={() => onGo("room")}>
                  Event room
                </button>
              </div>
            </div>
          </section>

          <div className="dashboard-stats">
            <div>
              <strong>
                {
                  state.requests.filter(
                    (r) => r.eventId === event.id && r.status === "pending",
                  ).length
                }
              </strong>
              Requests to review
            </div>
            <div>
              <strong>
                {approvedCount(state, event.id)} / {event.capacity}
              </strong>
              Confirmed guests
            </div>
            <div>
              <strong>
                {
                  state.requests.filter(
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
                onClick={() => onSetQueueFilter(id)}
              >
                {label} (
                {
                  state.requests.filter(
                    (r) =>
                      r.eventId === event.id &&
                      (id === "all" || r.status === id),
                  ).length
                }
                )
              </button>
            ))}
          </div>

          {!state.requests.some(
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
            {state.requests
              .filter(
                (r) =>
                  r.eventId === event.id &&
                  (queueFilter === "all" || r.status === queueFilter),
              )
              .sort(
                (a, b) =>
                  Number(b.status === "pending") - Number(a.status === "pending"),
              )
              .map((r) => {
                const rep = reputation(state, r.user);
                return (
                  <article className="applicant" key={r.id}>
                    <MehfilAvatar
                      name={auth.profiles.find((p) => p.id === r.user)?.name || r.user}
                      avatarConfig={auth.profiles.find((p) => p.id === r.user)?.avatar}
                      size={40}
                      className="applicant-avatar"
                    />
                    <div>
                      <h3>
                        {auth.profiles.find((p) => p.id === r.user)?.name ||
                          r.user}{" "}
                        <small>
                          {auth.profiles.find((p) => p.id === r.user)?.verified
                            ? "✓ Profile complete"
                            : "Profile incomplete"}
                        </small>
                      </h3>
                      <p>{r.note}</p>
                      {!!event.priceInr && (
                        <p className="collection-status">
                          {priceLabel(event)} · Host collects at venue. No online payment.
                        </p>
                      )}
                      <span className="muted">
                        {r.status}
                        {r.checkedIn ? " · Checked in" : ""} ·{" "}
                        {rep.count
                          ? `${rep.average}/5 from ${rep.count} completed ${rep.count === 1 ? "review" : "reviews"}`
                          : "No completed reviews yet"}
                        {rep.tags.length > 0 && ` · ${rep.tags.join(", ")}`}
                      </span>
                    </div>
                    <div className="inline-actions">
                      {r.status === "pending" && event.host === user ? (
                        <>
                          <button
                            className="primary"
                            onClick={() => onApprove(r.id)}
                          >
                            Approve
                          </button>
                          <button
                            className="secondary"
                            onClick={() => onDecline(r.id)}
                          >
                            Decline
                          </button>
                        </>
                      ) : r.status === "approved" && event.host === user ? (
                        <button
                          className="text-button"
                          onClick={() => {
                            if (
                              confirm(
                                "Remove this guest's room and entry pass access?",
                              )
                            )
                              onRemove(r.id);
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
        This is a single-browser simulation. Switching roles is for testing, not access control.
      </p>
    </>
  );
}

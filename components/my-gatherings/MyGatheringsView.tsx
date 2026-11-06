import React from "react";
import type { State } from "@/types";
import Art from "@/components/layout/Art";
import { dateLabel, timeLabel, priceLabel } from "@/components/layout/formatters";

export interface MyGatheringsViewProps {
  state: State;
  user: string;
  onGo: (view: string, eventId?: string) => void;
}

export default function MyGatheringsView({
  state,
  user,
  onGo,
}: MyGatheringsViewProps) {
  const userRequests = state.requests.filter((r) => r.user === user);

  return (
    <>
      <section className="page-heading">
        <h1>My gatherings.</h1>
      </section>
      {userRequests.length === 0 ? (
        <div className="empty">
          <h2>No gatherings yet.</h2>
          <p>You haven't requested a gathering yet.</p>
          <button className="primary" onClick={() => onGo("discover")}>
            Find your first gathering
          </button>
        </div>
      ) : (
        userRequests.map((r) => {
          const e = state.events.find((event) => event.id === r.eventId);
          if (!e) return null;
          return (
            <div className="plan-row gathering-plan" key={r.id}>
              <button
                className="plan-photo"
                aria-label={`View ${e.title}`}
                onClick={() => onGo("event", e.id)}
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
                    {r.paymentStatus === "paid"
                      ? "✓ Paid online"
                      : r.status === "cancelled" ||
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
                    onClick={() => onGo("pass", e.id)}
                  >
                    {r.checkedIn ? "Used pass" : "Entry pass"} ↗
                  </button>
                )}
                {r.status === "approved" && !!e.priceInr && r.paymentStatus !== "paid" && (
                  <button
                    className="secondary"
                    onClick={() => onGo("payment", e.id)}
                    style={{ borderColor: "var(--accent, #e11d48)", color: "var(--accent, #e11d48)" }}
                  >
                    Pay ₹{e.priceInr} Online
                  </button>
                )}
                <button
                  className="secondary"
                  onClick={() =>
                    onGo(r.status === "approved" ? "room" : "event", e.id)
                  }
                >
                  {r.status === "approved" ? "Open room" : "View request"}
                </button>
              </div>
            </div>
          );
        })
      )}
    </>
  );
}

import type { State, DemoAuth } from "@/types";
import Art from "@/components/layout/Art";
import { dateLabel } from "@/components/layout/formatters";

export interface NotificationsViewProps {
  state: State;
  user: string;
  auth: DemoAuth;
  onGo: (view: string, eventId?: string) => void;
}

export default function NotificationsView({
  state,
  user,
  auth,
  onGo,
}: NotificationsViewProps) {
  const userRequests = state.requests.filter(
    (r) =>
      r.user === user ||
      state.events.some((e) => e.id === r.eventId && e.host === user),
  );

  return (
    <>
      <section className="page-heading">
        <h1>Your updates.</h1>
      </section>
      {userRequests.map((r) => {
        const event = state.events.find((e) => e.id === r.eventId);
        const isHost = state.events.some(
          (e) => e.id === r.eventId && e.host === user,
        );
        const profileName =
          auth.profiles.find((p) => p.id === r.user)?.name || r.user;

        return (
          <article className="plan-row update-card" key={r.id}>
            <div className="update-photo">
              <Art
                event={event}
                kind={event?.symbol || "dice"}
              />
            </div>
            <div className="update-content">
              <span className={`update-status status-${r.status}`}>
                {r.checkedIn
                  ? "Checked in"
                  : r.status === "pending"
                    ? isHost
                      ? "Needs your review"
                      : "Awaiting host"
                    : r.status === "approved"
                      ? isHost
                        ? "Guest approved"
                        : "You're on the list"
                      : r.status === "cancelled"
                        ? "Cancelled"
                        : "Request closed"}
              </span>
              <h2>{event?.title}</h2>
              <p>
                {profileName}: {r.status}
                {r.checkedIn ? " · Checked in" : ""}
              </p>
              <p className="update-next">
                {isHost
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
                {dateLabel(event?.date || state.events[0].date)} · {event?.area}
              </small>
            </div>
            <button
              className="secondary"
              onClick={() =>
                onGo(
                  isHost
                    ? "dashboard"
                    : r.status === "approved"
                      ? "room"
                      : "event",
                  r.eventId,
                )
              }
            >
              {isHost
                ? "Review guest list"
                : r.status === "approved"
                  ? "Open room"
                  : "View gathering"}
            </button>
          </article>
        );
      })}
      {!userRequests.length && (
        <div className="empty">
          <h2>No updates yet.</h2>
          <span className="empty-update-icon" aria-hidden="true">
            ⌁
          </span>
          <p>
            Your plans start with a hello. Find a gathering and request a
            place.
          </p>
          <button className="primary" onClick={() => onGo("discover")}>
            Explore gatherings
          </button>
        </div>
      )}
    </>
  );
}

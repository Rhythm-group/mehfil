import React from "react";
import type { Event, Request, State, DemoAuth, DemoProfile } from "@/types";
import type { Gender, JoinAnswers } from "@/types/conditions";
import Art from "@/components/layout/Art";
import { dateLabel, timeLabel, priceLabel, joinLabel } from "@/components/layout/formatters";
import { conditionLabels, checkConditions } from "@/lib/conditions";
import { approvedCount, seed } from "@/lib/domain";

export interface GatheringDetailsProps {
  event: Event;
  user: string;
  mine?: Request;
  profile?: DemoProfile;
  state: State;
  auth: DemoAuth;
  onGo: (view: string, eventId?: string) => void;
  onShare: (destination: "event" | "room") => void;
  onCancelRequest: (requestId: string) => void;
  onApplyRequest: (
    note: string,
    answers: JoinAnswers,
  ) => void;
  onNeedSignIn: () => void;
}

export default function GatheringDetails({
  event,
  user,
  mine,
  profile,
  state,
  auth,
  onGo,
  onShare,
  onCancelRequest,
  onApplyRequest,
  onNeedSignIn,
}: GatheringDetailsProps) {
  const isFull = approvedCount(state, event.id) >= event.capacity;
  const isHost = event.host === user;
  const spotsLeft = event.capacity - approvedCount(state, event.id);

  return (
    <>
      <button className="back" onClick={() => onGo("discover")}>
        ← All gatherings
      </button>
      <button
        className="share-button secondary"
        onClick={() => onShare("event")}
      >
        Share gathering
      </button>
      {!seed.events.some((e) => e.id === event.id) && (
        <p className="share-local-note">
          This gathering is saved on this browser. Its link only opens where it is already saved.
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
                  Exact address stays private until approval and the day of the gathering.
                </small>
              </dd>
            </div>
            <div>
              <dt>Your host</dt>
              <dd>
                {auth.profiles.find((p) => p.id === event.host)?.name || event.host}{" "}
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
                  auth.profiles.find((p) => p.id === event.host)?.name || "Host"
                ).charAt(0)}
              </span>
              <div>
                <p>Meet your host</p>
                <h2>
                  {auth.profiles.find((p) => p.id === event.host)?.name || "Host"}
                </h2>
                <small>
                  {event.area}
                  {event.city ? `, ${event.city}` : ""}
                </small>
              </div>
            </div>

            <div className="host-context">
              <span>
                {state.events.filter((e) => e.host === event.host).length}{" "}
                {state.events.filter((e) => e.host === event.host).length === 1
                  ? "gathering"
                  : "gatherings"}{" "}
                on Mehfil
              </span>
              <span>{event.capacity} spots in this group</span>
            </div>
            <details>
              <summary>More from this host</summary>
              {state.events
                .filter((e) => e.host === event.host)
                .map((e) => (
                  <button
                    key={e.id}
                    className="host-other-event"
                    onClick={() => onGo("event", e.id)}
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
            {isHost
              ? "Your gathering"
              : mine?.status === "pending"
                ? "Request sent"
                : mine?.status === "approved"
                  ? mine.checkedIn
                    ? "You're checked in"
                    : "You're on the list"
                  : mine && mine.status !== "cancelled"
                    ? "Request closed"
                    : isFull
                      ? "This gathering is full"
                      : event.joinMode === "open"
                        ? "Join this gathering"
                        : "Request a place"}
          </h2>
          <p className="registration-price">{priceLabel(event)}</p>
          {!!event.priceInr && (
            <p className="payment-note">
              Pay at the venue. The host collects {priceLabel(event)} per person.
              Nothing is charged here.
              {event.includes && ` Includes: ${event.includes}.`} If you cancel, no payment is due here.
            </p>
          )}
          <p>
            {spotsLeft} of {event.capacity} spots available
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
                        onCancelRequest(mine.id);
                    }}
                  >
                    {event.joinMode === "open"
                      ? "Leave gathering"
                      : "Cancel request"}
                  </button>
                )}
              {mine.status === "approved" && (
                <>
                  <button className="primary" onClick={() => onGo("room")}>
                    Open room
                  </button>
                  <button className="secondary" onClick={() => onGo("pass")}>
                    Your entry pass
                  </button>
                </>
              )}
            </>
          ) : !isHost && isFull ? (
            <div className="full-gathering">
              <button className="primary" onClick={() => onGo("discover")}>
                Find another gathering
              </button>
            </div>
          ) : !isHost ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!profile) {
                  onNeedSignIn();
                  return;
                }
                const f = new FormData(e.currentTarget);
                const answers: JoinAnswers = {
                  gender: (f.get("joinGender") as Gender) || undefined,
                  age: Number(f.get("joinAge")) || undefined,
                  student: String(f.get("joinStudent") || ""),
                  woman: String(f.get("joinWoman") || ""),
                  profileComplete: !!profile?.name.trim() && !!profile?.email,
                  response: String(f.get("conditionResponse") || ""),
                };
                onApplyRequest(String(f.get("note") || "").trim(), answers);
              }}
            >
              {mine?.status === "cancelled" && (
                <p>
                  Your previous request was cancelled. You can request again below.
                </p>
              )}
              <label>
                Gender <small>(for ratio balance)</small>
                <select name="joinGender" required defaultValue="">
                  <option value="" disabled>
                    Select your gender
                  </option>
                  <option value="female">Woman / Female</option>
                  <option value="male">Man / Male</option>
                  <option value="non_binary">Non-binary</option>
                  <option value="prefer_not_to_say">Prefer not to say</option>
                </select>
              </label>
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
              {event.conditions?.studentsOnly || event.conditions?.womenOnly ? (
                <small>Answers are self-declared, not identity-verified.</small>
              ) : null}
              <button className="primary" disabled={isFull}>
                {joinLabel(event)}
              </button>
            </form>
          ) : (
            <button className="primary" onClick={() => onGo("dashboard")}>
              Manage gathering
            </button>
          )}
        </aside>
      </div>

      {(isHost || (mine && mine.status !== "cancelled") || !isFull) && (
        <div className="mobile-event-action">
          <div>
            <strong>
              {event.priceInr ? `${priceLabel(event)} per person` : "Free to join"}
            </strong>
            <small>
              {mine && mine.status !== "cancelled"
                ? event.joinMode === "open" && mine.status === "approved"
                  ? "You're in"
                  : `Request ${mine.status}`
                : `${spotsLeft} spots left · ${event.joinMode === "open" ? "Join instantly" : "Host approval"}`}
            </small>
          </div>
          <button
            className="primary"
            onClick={() => {
              if (isHost) onGo("dashboard");
              else if (mine?.status === "approved") onGo("pass");
              else if ((!mine || mine.status === "cancelled") && isFull)
                onGo("discover");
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
            {isHost
              ? "Manage gathering"
              : mine?.status === "approved"
                ? "Show entry pass"
                : mine && mine.status !== "cancelled"
                  ? "View request"
                  : isFull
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
  );
}

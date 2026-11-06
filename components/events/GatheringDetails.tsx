import React from "react";
import type { Event, Request, State, DemoAuth, DemoProfile } from "@/types";
import type { Gender, JoinAnswers } from "@/types/conditions";
import Art from "@/components/layout/Art";
import MehfilAvatar from "@/components/avatar/MehfilAvatar";
import { dateLabel, priceLabel, joinLabel } from "@/components/layout/formatters";
import { conditionLabels } from "@/lib/conditions";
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

function getTimeOfDay(timeStr: string): "morning" | "afternoon" | "evening" {
  const hour = parseInt(timeStr.split(":")[0], 10) || 8;
  if (hour < 12) return "morning";
  if (hour < 17) return "afternoon";
  return "evening";
}

function getDayOfWeek(dateStr: string): string {
  try {
    const d = new Date(dateStr + "T12:00:00+05:30");
    return d.toLocaleDateString("en-IN", {
      weekday: "long",
      timeZone: "Asia/Kolkata",
    });
  } catch {
    return "Sunday";
  }
}

export function formatEditorialTime(timeStr: string): string {
  const [hStr, mStr] = timeStr.split(":");
  let h = parseInt(hStr, 10) || 0;
  const m = parseInt(mStr, 10) || 0;
  const ampm = h >= 12 ? "PM" : "AM";
  h = h % 12;
  if (h === 0) h = 12;
  const mFormatted = String(m).padStart(2, "0");
  return `${h}:${mFormatted} ${ampm}`;
}

function formatEditorialTitle(title: string) {
  if (title.toLowerCase().includes("nowhere in particular")) {
    return <>Coffee, then <em>nowhere</em> in particular.</>;
  }
  if (title.toLowerCase().includes("one more round")) {
    return <>One <em>more</em> round?</>;
  }
  if (title.toLowerCase().includes("bring a song")) {
    return <>Bring a <em>song.</em> Stay a while.</>;
  }
  if (title.toLowerCase().includes("listening sunday")) {
    return <>Listening <em>Sunday</em></>;
  }
  const words = title.split(" ");
  if (words.length <= 1) return <em>{title}</em>;
  const targetIndex = words.length > 2 ? Math.floor(words.length / 2) : 1;
  return (
    <>
      {words.map((w, i) => (
        <React.Fragment key={i}>
          {i === targetIndex ? <em>{w}</em> : w}
          {i < words.length - 1 ? " " : ""}
        </React.Fragment>
      ))}
    </>
  );
}

interface ScheduleStep {
  time: string;
  what: string;
}

function getEditorialSchedule(event: Event): { header: string; steps: ScheduleStep[] } {
  const timeOfDay = getTimeOfDay(event.time);
  const header = `How the ${timeOfDay} goes`;

  if (event.id === "coffee-walk") {
    return {
      header: "How the morning goes",
      steps: [
        { time: "8:00 AM", what: "first cup, hellos" },
        { time: "8:30 AM", what: "conversation, no agenda" },
        { time: "9:15 AM", what: "a slow wander outdoors" },
        { time: "10:00 AM", what: "second cup, or head home" },
      ],
    };
  }

  const [startH, startM] = event.time.split(":").map(Number);
  const [endH, endM] = event.end.split(":").map(Number);
  const startTotal = (startH || 8) * 60 + (startM || 0);
  const endTotal = (endH || 10) * 60 + (endM || 0);
  const diff = Math.max(endTotal - startTotal, 60);

  const formatMin = (totalMins: number) => {
    const h = Math.floor(totalMins / 60) % 24;
    const m = totalMins % 60;
    const timeStr = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    return formatEditorialTime(timeStr);
  };

  const step1Time = formatEditorialTime(event.time);
  const step2Time = formatMin(Math.round(startTotal + diff * 0.25));
  const step3Time = formatMin(Math.round(startTotal + diff * 0.65));
  const step4Time = formatEditorialTime(event.end);

  const cat = event.category.toLowerCase();
  let step1What = "first cup, hellos";
  let step2What = "conversation, no agenda";
  let step3What = "a slow wander outdoors";
  let step4What = "second cup, or head home";

  if (cat.includes("board") || cat.includes("game")) {
    step1What = "doors open, settle in";
    step2What = "learn a quick first game";
    step3What = "the main table game";
    step4What = "one last round & wrap up";
  } else if (cat.includes("music") || cat.includes("record")) {
    step1What = "arrivals, first song queue";
    step2What = "listening round & stories";
    step3What = "tea, flips & conversation";
    step4What = "closing tracks & quiet goodbyes";
  } else if (
    cat.includes("sport") ||
    cat.includes("badminton") ||
    cat.includes("fitness")
  ) {
    step1What = "warm-up & friendly rallies";
    step2What = "doubles rotations";
    step3What = "fun match play";
    step4What = "cool down & chai";
  } else if (
    cat.includes("book") ||
    cat.includes("read") ||
    cat.includes("writing")
  ) {
    step1What = "settle in & quiet hellos";
    step2What = "first quiet reading block";
    step3What = "pause for tea & thoughts";
    step4What = "wrap up & book recommendations";
  } else if (
    cat.includes("food") ||
    cat.includes("coffee") ||
    cat.includes("tea") ||
    cat.includes("dinner")
  ) {
    step1What = "first cup, hellos";
    step2What = "conversation, no agenda";
    step3What = "a slow wander & stories";
    step4What = "second cup, or head home";
  }

  return {
    header,
    steps: [
      { time: step1Time, what: step1What },
      { time: step2Time, what: step2What },
      { time: step3Time, what: step3What },
      { time: step4Time, what: step4What },
    ],
  };
}

function getEditorialBringItems(event: Event): string[] {
  const cat = event.category.toLowerCase();
  if (event.id === "coffee-walk") {
    return [
      "yourself, as you are",
      "a mug if you like",
      "walking shoes",
      "a story or two",
      "no plans after",
    ];
  }
  if (cat.includes("board") || cat.includes("game")) {
    return [
      "yourself, as you are",
      "a favourite board game",
      "curiosity for new games",
      "a snack to share",
      "no plans after",
    ];
  }
  if (cat.includes("music") || cat.includes("record")) {
    return [
      "yourself, as you are",
      "one record or song",
      "the story behind it",
      "listening ears",
      "no performances",
    ];
  }
  if (
    cat.includes("sport") ||
    cat.includes("badminton") ||
    cat.includes("fitness")
  ) {
    return [
      "yourself, as you are",
      "a racket if you have one",
      "comfortable shoes",
      "a water bottle",
      "no rush after",
    ];
  }
  if (cat.includes("book") || cat.includes("read") || cat.includes("art")) {
    return [
      "yourself, as you are",
      "a book or notebook",
      "a favourite pen",
      "a quiet mind",
      "no rush after",
    ];
  }
  return [
    "yourself, as you are",
    "an open mind",
    "a question or two",
    "comfortable clothes",
    "no rush to leave",
  ];
}

function getEditorialLead(event: Event): string {
  if (event.id === "coffee-walk") {
    return "Slow mornings, good coffee, and absolutely nowhere to be.";
  }
  if (event.id === "sunday-table") {
    return "An easy Sunday around the table, a few good games, and no hurry at all.";
  }
  if (event.id === "listening-room") {
    return "A quiet listening room for favourite records, honest stories, and zero pressure.";
  }
  const firstSentence = event.description.split(/(?<=[.!?])\s+/)[0];
  return firstSentence || event.description;
}

function getEditorialCtaNote(event: Event): string {
  if (event.id === "coffee-walk") return "a little room for a slow morning.";
  if (event.id === "sunday-table") return "always room for one more round.";
  if (event.id === "listening-room") return "bring your song, take your time.";
  const timeOfDay = getTimeOfDay(event.time);
  return `a little room for a slow ${timeOfDay}.`;
}

function getEditorialPhotoCaption(event: Event): string {
  if (event.id === "coffee-walk") return "outdoors, sunday morning";
  if (event.id === "sunday-table") return "board games, sunday afternoon";
  if (event.id === "listening-room") return "music, saturday evening";
  const weekday = getDayOfWeek(event.date);
  const timeOfDay = getTimeOfDay(event.time);
  return `${event.category.toLowerCase()}, ${weekday.toLowerCase()} ${timeOfDay}`;
}

function getEditorialFooterNote(event: Event): string {
  if (event.id === "coffee-walk") return "no plan is the plan.";
  if (event.id === "sunday-table") return "dice, cards, and quiet company.";
  if (event.id === "listening-room") return "the music speaks for itself.";
  return "no plan is the plan.";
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

  const hostProfile = auth.profiles.find((p) => p.id === event.host);
  const hostName = hostProfile?.name || event.host;
  const otherHostEvents = state.events.filter((e) => e.host === event.host);

  const timeOfDay = getTimeOfDay(event.time);
  const weekday = getDayOfWeek(event.date);
  const schedule = getEditorialSchedule(event);
  const bringItems = getEditorialBringItems(event);
  const lead = getEditorialLead(event);
  const ctaNote = getEditorialCtaNote(event);
  const photoCaption = getEditorialPhotoCaption(event);
  const footerNote = getEditorialFooterNote(event);
  const priceStamp = event.priceInr ? `RS ${event.priceInr}` : "FREE";
  const editorialTime = formatEditorialTime(event.time);

  return (
    <div className="event-page-container">
      <div className="event-page-top-actions">
        <button className="back" onClick={() => onGo("discover")}>
          ← All gatherings
        </button>
        <button
          className="share-button secondary"
          onClick={() => onShare("event")}
        >
          Share gathering
        </button>
      </div>

      {!seed.events.some((e) => e.id === event.id) && (
        <p className="share-local-note">
          This gathering is saved on this browser. Its link only opens where it is already saved.
        </p>
      )}

      <article className="event-page detail-layout">
        <h1 className="event-page__title detail-title">
          {formatEditorialTitle(event.title)}
        </h1>

        <div className="event-page__row">
          <div className="event-page__main">
            <div className="event-page__host">
              <MehfilAvatar
                name={hostName}
                avatarConfig={hostProfile?.avatar}
                size={26}
                className="event-host-avatar-badge"
              />
              <span className="tag">Hosted by</span>
              <span className="hl hl--host">{hostName}</span>
            </div>

            <div className="event-page__marker">
              <span>The idea</span>
            </div>
            <p className="event-page__lead">{lead}</p>
            <div className="event-page__body">
              <p>
                This one is simple on purpose. We meet on{" "}
                <span className="hl hl--date">{dateLabel(event.date)}</span> at{" "}
                <span className="hl hl--time">{editorialTime}</span>,
                somewhere quiet in{" "}
                <span className="hl hl--place">
                  {event.area}
                  {event.city ? `, ${event.city}` : ""}
                </span>
                , and we let the {timeOfDay} decide the rest. No agenda beyond
                the first {event.category.toLowerCase().includes("game") ? "game" : "cup"}.
              </p>
              {event.id === "coffee-walk" ? (
                <>
                  <p>
                    Good coffee, a little conversation, and a slow wander outdoors
                    with nowhere in particular to get to. Some mornings call for a
                    plan; this is not one of them. Bring yourself as you are, leave
                    the hurry at home, and let the conversation go wherever it
                    goes.
                  </p>
                  <p>
                    It stays small on purpose, so it never turns into a networking
                    thing. Just a few people, a table in the sun, and the kind of
                    unhurried Sunday morning that usually only happens by
                    accident.
                  </p>
                </>
              ) : (
                <>
                  <p>{event.description}</p>
                  <p>
                    It stays small on purpose, so it never turns into a crowd.
                    Just a few people ({event.capacity} spots total), a friendly table,
                    and the kind of unhurried {weekday} that usually only
                    happens by accident.
                  </p>
                </>
              )}
            </div>

            <div className="event-page__marker">
              <span>{schedule.header}</span>
            </div>
            <div className="event-page__plan">
              {schedule.steps.map((step, idx) => (
                <div key={idx} className="event-page__step">
                  <span className="t">{step.time}</span>
                  <span className="leader"></span>
                  <span className="what">{step.what}</span>
                </div>
              ))}
            </div>

            <div className="event-page__marker">
              <span>What to bring</span>
            </div>
            <div className="event-page__bring">
              {bringItems.map((item, idx) => (
                <span key={idx} className="item">
                  {item}
                </span>
              ))}
            </div>

            <div className="event-page__marker">
              <span>Good to know</span>
            </div>
            <div className="event-page__body">
              {event.id === "coffee-walk" ? (
                <p>
                  It's free and it's outdoors, so dress for the morning. We keep the group small on purpose, which is why there are only a handful of spots.
                </p>
              ) : (
                <p>
                  {event.priceInr
                    ? `Host collects ${priceLabel(event)} at the venue. Nothing is charged here. `
                    : "It's free to join. "}
                  {event.rules ||
                    "Alcohol-free and community-minded. We keep the group small on purpose, which is why there are only a handful of spots."}
                </p>
              )}
            </div>

            <section
              className={`join-conditions event-page__conditions ${
                event.id === "coffee-walk" ? "sr-only" : ""
              }`}
            >
              <div className="event-page__marker">
                <span>Who can join</span>
              </div>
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

            <aside className="join-panel event-page__join-panel" id="join-request" tabIndex={-1}>
              <h2 className="sr">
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

              <span className="registration-price sr-only">{priceLabel(event)}</span>
              {!!event.priceInr && (
                <div className="event-payment-banner">
                  <div className="payment-price-row">
                    <span className="price-tag-badge">₹{event.priceInr} / person</span>
                    {mine?.paymentStatus === "paid" ? (
                      <span className="badge-paid-pill">✓ Paid Online</span>
                    ) : (
                      <span className="badge-venue-pill">UPI · Card · Pay at Venue</span>
                    )}
                  </div>
                  {event.includes && (
                    <p className="payment-includes">Includes: {event.includes}</p>
                  )}
                  {mine?.paymentStatus !== "paid" && (
                    <p className="payment-note">
                      Secure checkout with UPI, Card, Net Banking, or choose to pay at the venue.
                    </p>
                  )}
                </div>
              )}

              {mine && mine.status !== "cancelled" ? (
                <div className="event-page__status-box">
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
                  {mine.paymentStatus === "paid" && (
                    <div className="paid-status-chip">
                      ✓ Paid ₹{event.priceInr} online · Spot confirmed
                    </div>
                  )}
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
                    <div className="join-actions">
                      <button className="primary event-page__apply-btn" onClick={() => onGo("room")}>
                        Open room
                      </button>
                      <button className="secondary" onClick={() => onGo("pass")}>
                        Your entry pass
                      </button>
                      {!!event.priceInr && mine.paymentStatus !== "paid" && (
                        <button
                          className="secondary"
                          onClick={() => onGo("payment", event.id)}
                          style={{ borderColor: "var(--accent, #e11d48)", color: "var(--accent, #e11d48)" }}
                        >
                          💳 Pay ₹{event.priceInr} Online
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ) : !isHost && isFull ? (
                <div className="full-gathering">
                  <button className="primary event-page__apply-btn" onClick={() => onGo("discover")}>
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
                    const note = String(f.get("note") || "").trim();
                    if (event.priceInr && event.priceInr > 0) {
                      onGo("payment", event.id);
                    } else {
                      onApplyRequest(note, answers);
                    }
                  }}
                >
                  {mine?.status === "cancelled" && (
                    <p>
                      Your previous request was cancelled. You can request again below.
                    </p>
                  )}
                  
                  {/* Subtle, editorial inputs for required request data */}
                  <div className="event-page__form-fields">
                    <label>
                      Gender <small>(for ratio balance)</small>
                      <select name="joinGender" defaultValue="">
                        <option value="">
                          Select your gender (optional)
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
                          <option value="">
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
                          <option value="">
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
                  </div>

                  <div className="event-page__apply">
                    <button className="primary event-page__apply-btn" disabled={isFull}>
                      {event.id === "coffee-walk" && (!mine || mine.status === "cancelled")
                        ? "Count me in →"
                        : event.priceInr
                          ? `Proceed to Payment (₹${event.priceInr}) →`
                          : joinLabel(event)}
                    </button>
                    <span className="event-page__apply-note">
                      {event.priceInr
                        ? "Instant UPI, Card, Net Banking or Pay at Venue"
                        : ctaNote}
                    </span>
                  </div>
                </form>
              ) : (
                <div className="event-page__apply">
                  <button className="primary event-page__apply-btn" onClick={() => onGo("dashboard")}>
                    Manage gathering
                  </button>
                </div>
              )}
            </aside>
          </div>

          <aside className="event-page__side">
            <figure className="event-page__print">
              <span className="event-page__tape"></span>
              <Art kind={event.symbol} event={event} />
              <span className="event-page__caption">{photoCaption}</span>
              <span className="event-page__free">{priceStamp}</span>
            </figure>

            <dl className="event-page__facts facts">
              <div className="event-page__fact">
                <dt>
                  <span>Date</span>
                  <span className="leader" aria-hidden="true"></span>
                </dt>
                <dd>{dateLabel(event.date)}</dd>
              </div>
              <div className="event-page__fact">
                <dt>
                  <span>Time</span>
                  <span className="leader" aria-hidden="true"></span>
                </dt>
                <dd>{editorialTime}</dd>
              </div>
              <div className="event-page__fact">
                <dt>
                  <span>Location</span>
                  <span className="leader" aria-hidden="true"></span>
                </dt>
                <dd>
                  {event.area}
                  {event.city ? `, ${event.city}` : ""}
                </dd>
              </div>
              <div className="event-page__fact">
                <dt>
                  <span>Hosted by</span>
                  <span className="leader" aria-hidden="true"></span>
                </dt>
                <dd>{hostName}</dd>
              </div>
              <div className="event-page__fact">
                <dt>
                  <span>Cost</span>
                  <span className="leader" aria-hidden="true"></span>
                </dt>
                <dd>{priceLabel(event)}</dd>
              </div>
            </dl>
            <div className="event-page__venue-note">
              exact venue to be confirmed - placeholder
            </div>

            <section className="meet-host" aria-label="Meet your host">
              <div className="host-card-top">
                <MehfilAvatar
                  name={hostName}
                  avatarConfig={hostProfile?.avatar}
                  size={52}
                  className="meet-host-avatar"
                />
                <div>
                  <p>Meet your host</p>
                  <h2>{hostName}</h2>
                  <small>
                    {event.area}
                    {event.city ? `, ${event.city}` : ""}
                  </small>
                </div>
              </div>

              <div className="host-context">
                <span>
                  {otherHostEvents.length}{" "}
                  {otherHostEvents.length === 1 ? "gathering" : "gatherings"} on Mehfil
                </span>
                <span>{event.capacity} spots in this group</span>
              </div>
              <details>
                <summary>More from this host</summary>
                {otherHostEvents.map((e) => (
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
          </aside>
        </div>

        <div className="event-page__footer">
          <span className="event-page__spots">{spotsLeft} spots left</span>
          <span className="event-page__note">{footerNote}</span>
          <svg
            className="event-page__scribble"
            width="52"
            height="16"
            viewBox="0 0 52 16"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M2 10 C 8 2, 14 14, 20 8 S 32 2, 38 8 S 48 12, 50 6"
              stroke="#B5502A"
              strokeWidth="2.5"
              strokeLinecap="round"
              fill="none"
            />
          </svg>
        </div>

        <div className="event-page__sample">
          description, schedule and bring list are sample copy - placeholders for the real text
        </div>
      </article>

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
    </div>
  );
}
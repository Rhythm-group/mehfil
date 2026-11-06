import React from "react";
import type { Event, Request, State, DemoAuth } from "@/types";
import { dateLabel, timeLabel } from "@/components/layout/formatters";
import MehfilAvatar from "@/components/avatar/MehfilAvatar";

export interface GatheringRoomProps {
  event: Event;
  user: string;
  mine?: Request;
  clock: string;
  state: State;
  auth: DemoAuth;
  onGo: (view: string) => void;
  onSendMessage: (text: string) => boolean;
}

export default function GatheringRoom({
  event,
  user,
  mine,
  clock,
  state,
  auth,
  onGo,
  onSendMessage,
}: GatheringRoomProps) {
  return (
    <>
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
          <button className="primary" onClick={() => onGo("pass")}>
            {mine.checkedIn ? "View used pass" : "Show entry pass"}
          </button>
        )}
      </div>

      <div className="room-layout">
        <section className="conversation">
          <h2>Group conversation</h2>
          {state.messages
            .filter((m) => m.eventId === event.id)
            .map((m) => (
              <div className="message message-with-avatar" key={m.id}>
                <MehfilAvatar
                  name={auth.profiles.find((p) => p.id === m.user)?.name || m.user}
                  avatarConfig={auth.profiles.find((p) => p.id === m.user)?.avatar}
                  size={32}
                  className="chat-avatar"
                />
                <div className="message-bubble">
                  <strong>
                    {auth.profiles.find((p) => p.id === m.user)?.name || m.user}
                    {m.user === event.host
                      ? " · Host"
                      : m.user === user
                        ? " · You"
                        : ""}
                  </strong>
                  <p>{m.text}</p>
                </div>
              </div>
            ))}
          <form
            className="compose"
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const f = new FormData(form);
              const text = String(f.get("message")).trim();
              if (!text) return;
              if (onSendMessage(text)) {
                form.reset();
              }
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
            <p className="room-address">{event.address}</p>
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
    </>
  );
}

import React from "react";
import type { Event } from "@/types";
import { dateLabel, priceLabel } from "@/components/layout/formatters";
import { seed } from "@/lib/domain";

export interface PrivateRoomLayoutProps {
  event: Event;
  user: string;
  access: boolean;
  displayView: string;
  onGo: (view: string) => void;
  onShareRoom: () => void;
  children: React.ReactNode;
}

export default function PrivateRoomLayout({
  event,
  user,
  access,
  displayView,
  onGo,
  onShareRoom,
  children,
}: PrivateRoomLayoutProps) {
  return (
    <>
      <button
        className="back"
        onClick={() => onGo(event.host === user ? "dashboard" : "plans")}
      >
        ← Your gatherings
      </button>
      <section className="page-heading private-heading">
        <p className="eyebrow">
          {event.area.toUpperCase()} · {dateLabel(event.date).toUpperCase()}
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
          {priceLabel(event)} per person · Pay the host at the venue. No online
          payment collected.
          {event.includes && ` Includes: ${event.includes}.`}
        </p>
      )}
      {displayView === "room" && access && (
        <div className="room-share">
          <button className="secondary" onClick={onShareRoom}>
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
            onClick={() => onGo(v)}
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
          <button onClick={() => onGo("event")}>View gathering</button>
        </div>
      ) : (
        children
      )}
    </>
  );
}

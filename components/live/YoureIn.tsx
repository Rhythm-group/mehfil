"use client";

import { useEffect, useRef, useState } from "react";
import type { Event, Request, RoomMember } from "@/types/domain";
import { timeLabel } from "@/lib/formatters";
import { useLive } from "./LiveContext";
import { Icon } from "./Art";
import Faces from "./Faces";

const SEEN = (requestId: string) => `mehfil-youre-in:${requestId}`;

/** The same scattered-looking numbers every time, from 0 to 1. */
const scatter = (n: number) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };

/** Paper scraps, one per cell of a 6 × 6 grid but anywhere inside it. They fall in once and stay where they land. */
const scraps = Array.from({ length: 36 }, (_, i) => ({
  "--x": `${(((i % 6) + scatter(i)) * 16).toFixed(1)}%`, "--y": `${((Math.floor(i / 6) + scatter(i + 50)) * 16).toFixed(1)}%`,
  "--turn": `${Math.round(scatter(i + 100) * 180)}deg`, "--wait": `${Math.round(scatter(i + 150) * 500)}ms`,
}) as React.CSSProperties);

/**
 * The moment a place is really confirmed: the host said yes (or it was open) and nothing is left
 * to pay. Shown once per place, whenever the guest next opens the gathering.
 */
export default function YoureIn({ event, request, members }: { event: Event; request: Request; members: RoomMember[] }) {
  const { profile, go } = useLive();
  const dialog = useRef<HTMLDialogElement>(null);
  const main = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    try { if (window.localStorage.getItem(SEEN(request.id))) return; window.localStorage.setItem(SEEN(request.id), "1"); } catch { return; }
    setOpen(true);
  }, [request.id]);
  useEffect(() => { if (open) { dialog.current?.showModal(); main.current?.focus(); } }, [open]);

  if (!open) return null;
  const name = profile?.name && profile.name !== "New member" ? profile.name.split(" ")[0] : "";
  const host = event.hostInfo?.name.split(" ")[0];
  const day = new Date(`${event.date}T12:00:00+05:30`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" });
  return <dialog ref={dialog} className="mf yi" aria-labelledby="youre-in" onClose={() => setOpen(false)}>
    <div className="yi-scraps" aria-hidden="true">{scraps.map((style, i) => <i key={i} style={style} />)}</div>
    <button type="button" className="ev-round yi-close" aria-label="Close" onClick={() => dialog.current?.close()}><Icon name="close" /></button>
    <div className="yi-text">
      <h2 id="youre-in">You&apos;re in{name ? <>, <br />{name}!</> : "!"}</h2>
      <p className="yi-what">{host ? `${host} has a place for you at` : "You have a place at"} <strong>{event.title}</strong>. {day}, {timeLabel(event.time)}.</p>
      <Faces members={members} />
      <p>{request.friendToken ? "Next, send your +1 their invite link. It's on the gathering's page." : "Say hi before you go. It makes walking in much easier."}</p>
      <div className="yi-actions">
        <button type="button" className="mf-btn" ref={main} onClick={() => go("room", event.id)}><Icon name="chat" />Say hi to the group</button>
        <button type="button" className="mf-btn mf-btn--quiet" onClick={() => go("pass", event.id)}><Icon name="ticket" />See my ticket</button>
      </div>
    </div>
  </dialog>;
}

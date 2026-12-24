"use client";

import { useEffect, useState } from "react";
import type { Message } from "@/types/domain";
import { useLive } from "@/components/live/LiveContext";
import { livePost, liveRequest } from "@/lib/api/live";

type MessagePage = { items: Message[]; nextCursor: string | null };

function mergeMessages(current: Message[], incoming: Message[]) {
  return [...new Map([...current, ...incoming].map((message) => [message.id, message])).values()]
    .sort((a, b) => (a.createdAt || "").localeCompare(b.createdAt || "") || a.id.localeCompare(b.id));
}

export default function RoomView() {
  const { event, hasRoom, mine, isHost, userId, profile, busy, run, go, showError } = useLive();
  const [messages, setMessages] = useState<Message[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const eventId = event?.id;

  // Poll for new messages every 15s while the room is open.
  useEffect(() => {
    setMessages([]);
    setCursor(null);
    if (!eventId || !hasRoom) return;
    let active = true;
    const refresh = async () => {
      try {
        const page = await liveRequest<MessagePage>(`/events/${encodeURIComponent(eventId)}/messages`);
        if (!active) return;
        setMessages((previous) => mergeMessages(previous, page.items));
        setCursor((previous) => previous || page.nextCursor);
      } catch (error) {
        if (active) showError(error);
      }
    };
    refresh();
    const timer = window.setInterval(refresh, 15000);
    return () => { active = false; window.clearInterval(timer); };
  }, [eventId, hasRoom]);

  const loadOlder = async () => {
    if (!cursor || !eventId) return;
    try {
      const page = await liveRequest<MessagePage>(`/events/${encodeURIComponent(eventId)}/messages?${new URLSearchParams({ before: cursor })}`);
      setMessages((previous) => mergeMessages(previous, page.items));
      setCursor(page.nextCursor);
    } catch (error) { showError(error); }
  };

  return <section className="live-panel"><button className="back" onClick={() => go("event")}>← Gathering</button>
    {!event || !hasRoom ? <p>Only the host and confirmed guests can enter this room.</p> : <>
      <h1>{event.title} · Room</h1>
      <p>{event.address}</p>
      {cursor && <button className="secondary" onClick={loadOlder}>Load older messages</button>}
      <div className="live-messages">{messages.map((m) => <p key={m.id}><strong>{m.user === userId ? "You" : m.senderName || (m.user === event.host ? "Host" : "Guest")}:</strong> {m.text}</p>)}</div>
      <form onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const text = String(new FormData(form).get("text"));
        run(async () => {
          const message = await livePost<Message>(`/events/${event.id}/messages`, { text });
          setMessages((previous) => mergeMessages(previous, [{ ...message, senderName: profile?.name || "You" }]));
        }, "Message sent.").then((saved) => { if (saved) form.reset(); });
      }}><label>Message <input name="text" required maxLength={1000} /></label><button className="primary" disabled={busy}>Send</button></form>
      {mine?.status === "approved" && <button className="secondary" onClick={() => go("pass")}>Show entry pass</button>}
      {isHost && <button className="secondary" onClick={() => go("checkin")}>Door check-in</button>}
      <button className="secondary" onClick={() => go("reviews")}>Feedback</button>
    </>}
  </section>;
}

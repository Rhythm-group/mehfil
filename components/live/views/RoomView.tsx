"use client";

import Avatar from "@/components/live/Avatar";
import CantMakeIt from "@/components/live/CantMakeIt";
import AddToCalendar from "@/components/live/AddToCalendar";
import VenueMap from "@/components/live/VenueMap";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Message, Payment, RoomMember } from "@/types/domain";
import { dateLabel, timeLabel } from "@/lib/formatters";
import { useLive } from "@/components/live/LiveContext";
import { liveAuth, livePost, liveRequest } from "@/lib/api/live";
import { PaymentNudge } from "@/components/live/Payments";

const MEMBER_PAYMENT: Partial<Record<Payment["status"], string>> = {
  due: "Not paid yet", received: "Paid", "pay-at-venue": "Pays at the venue", refund_due: "Refund owed", refund_failed: "Refund failed",
};

type Page = { items: Message[]; nextCursor?: string | null; syncToken: string; pinned?: Message | null };
type Pending = { clientId: string; text: string; status: "sending" | "failed"; error?: string };

/** With a live Realtime connection, polling is only a safety net; without one, it falls back to frequent checks. */
const SAFETY_POLL_MS = 60000;
const FALLBACK_POLL_MS = 4000;
const MEMBERS_FALLBACK_MS = 5 * 60000;
/** Coalesce bursts of notices (several messages at once) into one fetch. */
const NOTICE_DEBOUNCE_MS = 150;
const GROUP_GAP_MS = 5 * 60 * 1000;
const MAX_LENGTH = 1000;

const byTime = (a: Message, b: Message) => (a.createdAt || "").localeCompare(b.createdAt || "") || a.id.localeCompare(b.id);
const istDay = (iso?: string) => iso ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(iso)) : "";
const istTime = (iso?: string) => iso ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" }).format(new Date(iso)) : "";
const fullTime = (iso?: string) => iso ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date(iso)) : "";

/** One-tap messages on the gathering day, for when you're on the way. */
const GUEST_QUICK = ["Running late, about 15 min", "I'm here", "Can't find the place"];
const HOST_QUICK = ["We're starting soon", "Come in, we're inside"];

export default function RoomView() {
  const { event, hasRoom, mine, isHost, userId, profile, go, linkTo, today, state } = useLive();
  const eventId = event?.id;
  const [messages, setMessages] = useState<Message[]>([]);
  const [pinned, setPinned] = useState<Message | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [pending, setPending] = useState<Pending[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [closed, setClosed] = useState<string | null>(null);
  const [unseen, setUnseen] = useState(0);
  const [showDetails, setShowDetails] = useState(false);
  const [actionError, setActionError] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const syncToken = useRef<string | null>(null);
  const atBottom = useRef(true);
  const scrollToEnd = useRef(true);
  const preserveFrom = useRef<number | null>(null);
  const oldestLoaded = useRef<string | null>(null);

  /** Merge fetched messages by id: new ones are added, changed ones (removed, pinned) are replaced. */
  const merge = useCallback((incoming: Message[], { fromSync = false } = {}) => {
    if (!incoming.length) return;
    setMessages((current) => {
      const map = new Map(current.map((m) => [m.id, m]));
      let added = 0;
      for (const message of incoming) {
        const known = map.has(message.id);
        // A change to a message older than anything loaded (e.g. an old message being pinned) isn't inserted out of context.
        if (!known && fromSync && oldestLoaded.current && (message.createdAt || "") < oldestLoaded.current) continue;
        if (!known && message.user !== userId) added++;
        map.set(message.id, message);
      }
      if (fromSync && added && !atBottom.current) setUnseen((n) => n + added);
      return [...map.values()].sort(byTime);
    });
    for (const message of incoming) {
      if (message.pinnedAt && !message.deleted) setPinned(message);
      else setPinned((current) => (current?.id === message.id ? null : current));
    }
  }, [userId]);

  const handleRoomError = (error: unknown) => {
    const text = (error as Error).message || "";
    if (/closed|Forbidden|not found|messages have been deleted/i.test(text)) setClosed(text);
    else setActionError(text);
  };

  // First load: the latest page, the pinned message and who is in the room.
  useEffect(() => {
    setMessages([]); setPinned(null); setCursor(null); setPending([]); setClosed(null);
    syncToken.current = null; oldestLoaded.current = null;
    if (!eventId || !hasRoom) { setLoading(false); return; }
    let active = true;
    setLoading(true);
    liveRequest<Page>(`/events/${encodeURIComponent(eventId)}/messages`)
      .then((page) => {
        if (!active) return;
        oldestLoaded.current = page.items[0]?.createdAt || null;
        scrollToEnd.current = true;
        setMessages(page.items);
        setPinned(page.pinned || null);
        setCursor(page.nextCursor || null);
        syncToken.current = page.syncToken;
      })
      .catch((error) => { if (active) handleRoomError(error); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [eventId, hasRoom]);

  const [connection, setConnection] = useState<"connecting" | "live" | "fallback">("connecting");
  const live = connection === "live";
  const known = useRef(new Map<string, string | undefined>());
  useEffect(() => { known.current = new Map(messages.map((m) => [m.id, m.updatedAt])); }, [messages]);

  const loadMembers = useCallback(() => {
    if (!eventId) return;
    liveRequest<{ members: RoomMember[] }>(`/events/${encodeURIComponent(eventId)}/room`).then((r) => setMembers(r.members)).catch(() => {});
  }, [eventId]);

  /** Fetch only what changed since the last sync. Concurrent calls share one request. */
  const syncing = useRef<Promise<void> | null>(null);
  const sync = useCallback(async () => {
    if (!eventId || !syncToken.current) return;
    if (syncing.current) return syncing.current;
    syncing.current = (async () => {
      try {
        const page = await liveRequest<Page>(`/events/${encodeURIComponent(eventId)}/messages?${new URLSearchParams({ since: syncToken.current! })}`);
        syncToken.current = page.syncToken;
        merge(page.items, { fromSync: true });
      } catch (error) {
        handleRoomError(error);
      } finally { syncing.current = null; }
    })();
    return syncing.current;
  }, [eventId, merge]);

  // Live updates: subscribe to this room's private Realtime channel. Notices say what changed (no text);
  // we fetch only changes we don't already have, so our own sends don't trigger a second download.
  useEffect(() => {
    if (!eventId || !hasRoom || closed) return;
    let client: ReturnType<typeof liveAuth>;
    try { client = liveAuth(); } catch { return; }
    let debounce = 0;
    let cancelled = false;
    const scheduleSync = () => { window.clearTimeout(debounce); debounce = window.setTimeout(() => void sync(), NOTICE_DEBOUNCE_MS); };
    const channel = client.channel(`room:${eventId}`, { config: { private: true } })
      .on("broadcast", { event: "message" }, ({ payload }) => {
        const notice = payload as { id?: string; updatedAt?: string };
        const have = notice.id ? known.current.get(notice.id) : undefined;
        if (notice.id && have && notice.updatedAt && Date.parse(have) >= Date.parse(notice.updatedAt)) return; // Already up to date.
        scheduleSync();
      })
      .on("broadcast", { event: "members" }, () => loadMembers())
      .on("broadcast", { event: "closed" }, () => setClosed("The host cancelled this gathering."));
    (async () => {
      await client.realtime.setAuth(); // Private channels are authorised with the signed-in user's token.
      if (cancelled) return;
      channel.subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setConnection("live");
          void sync(); loadMembers(); // Catch up on anything missed while disconnected.
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          setConnection("fallback"); // Realtime unavailable or not enabled: polling keeps the room working.
        }
      });
    })().catch(() => setConnection("fallback"));
    return () => { cancelled = true; window.clearTimeout(debounce); void client.removeChannel(channel); };
  }, [eventId, hasRoom, closed, sync, loadMembers]);

  // Safety net: an occasional check when live, frequent checks only if Realtime isn't connected.
  useEffect(() => {
    if (!eventId || !hasRoom || closed) return;
    const check = () => { if (document.visibilityState === "visible") void sync(); };
    const timer = window.setInterval(check, live ? SAFETY_POLL_MS : FALLBACK_POLL_MS);
    const members = window.setInterval(loadMembers, live ? MEMBERS_FALLBACK_MS * 2 : MEMBERS_FALLBACK_MS);
    const onVisible = () => { if (document.visibilityState === "visible") void sync(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearInterval(timer); window.clearInterval(members); document.removeEventListener("visibilitychange", onVisible); };
  }, [eventId, hasRoom, closed, live, sync, loadMembers]);

  useEffect(() => { if (eventId && hasRoom) loadMembers(); }, [eventId, hasRoom, loadMembers]);

  // Keep the view pinned to the newest message unless the reader has scrolled up.
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    if (preserveFrom.current !== null) {
      list.scrollTop += list.scrollHeight - preserveFrom.current; // Older messages were added above.
      preserveFrom.current = null;
    } else if (scrollToEnd.current || atBottom.current) {
      list.scrollTop = list.scrollHeight;
      scrollToEnd.current = false;
    }
  }, [messages, pending, loading]);

  const onScroll = () => {
    const list = listRef.current;
    if (!list) return;
    atBottom.current = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
    if (atBottom.current) setUnseen(0);
  };

  const jumpToLatest = () => {
    const list = listRef.current;
    if (list) list.scrollTo({ top: list.scrollHeight, behavior: "smooth" });
    setUnseen(0);
  };

  const loadOlder = async () => {
    if (!cursor || !eventId) return;
    setLoadingOlder(true);
    try {
      const page = await liveRequest<Page>(`/events/${encodeURIComponent(eventId)}/messages?${new URLSearchParams({ before: cursor })}`);
      preserveFrom.current = listRef.current?.scrollHeight ?? null;
      oldestLoaded.current = page.items[0]?.createdAt || oldestLoaded.current;
      merge(page.items);
      setCursor(page.nextCursor || null);
    } catch (error) { handleRoomError(error); }
    finally { setLoadingOlder(false); }
  };

  const send = async (text: string, clientId = crypto.randomUUID()) => {
    if (!eventId) return;
    setPending((list) => [...list.filter((p) => p.clientId !== clientId), { clientId, text, status: "sending" }]);
    scrollToEnd.current = true;
    try {
      const message = await livePost<Message>(`/events/${encodeURIComponent(eventId)}/messages`, { text });
      setPending((list) => list.filter((p) => p.clientId !== clientId));
      scrollToEnd.current = true;
      merge([message]);
    } catch (error) {
      setPending((list) => list.map((p) => p.clientId === clientId ? { ...p, status: "failed", error: (error as Error).message } : p));
    }
  };

  const submit = () => {
    const text = draft.trim();
    if (!text || text.length > MAX_LENGTH) return;
    setDraft("");
    void send(text);
    composerRef.current?.focus();
  };

  const moderate = async (message: Message, action: "pin" | "unpin" | "delete") => {
    if (!eventId) return;
    if (action === "delete" && !window.confirm(message.user === userId ? "Delete this message for everyone?" : `Remove ${message.senderName || "this guest"}'s message for everyone?`)) return;
    setActionError("");
    try {
      const updated = await liveRequest<Message>(`/events/${encodeURIComponent(eventId)}/messages/${encodeURIComponent(message.id)}`, { method: "PATCH", body: JSON.stringify({ action }) });
      merge([updated]);
      if (action === "unpin") setPinned(null);
    } catch (error) { setActionError((error as Error).message); }
  };

  // Grow the composer with its content, up to about five lines.
  useLayoutEffect(() => {
    const box = composerRef.current;
    if (!box) return;
    box.style.height = "auto";
    box.style.height = `${Math.min(box.scrollHeight, 140)}px`;
  }, [draft]);

  const rows = useMemo(() => {
    const out: Array<{ kind: "day"; key: string; label: string } | { kind: "message"; key: string; message: Message; first: boolean; last: boolean }> = [];
    const todayIst = istDay(new Date().toISOString());
    const yesterdayIst = istDay(new Date(Date.now() - 86400000).toISOString());
    messages.forEach((message, index) => {
      const previous = messages[index - 1];
      const next = messages[index + 1];
      const day = istDay(message.createdAt);
      if (day !== istDay(previous?.createdAt)) {
        out.push({ kind: "day", key: `day-${day}`, label: day === todayIst ? "Today" : day === yesterdayIst ? "Yesterday" : dateLabel(day) });
      }
      const sameGroup = (a?: Message, b?: Message) => Boolean(a && b && a.user === b.user && istDay(a.createdAt) === istDay(b.createdAt)
        && Math.abs(Date.parse(b.createdAt || "") - Date.parse(a.createdAt || "")) < GROUP_GAP_MS);
      out.push({ kind: "message", key: message.id, message, first: !sameGroup(previous, message), last: !sameGroup(message, next) });
    });
    return out;
  }, [messages]);

  if (!event || !hasRoom) {
    return <section className="live-panel"><button className="back" onClick={() => go("event")}>← Gathering</button>
      <div className="live-empty"><h1>This room is private</h1><p>Only the host and confirmed guests can see the room for this gathering.</p></div></section>;
  }

  const hostName = members.find((m) => m.role === "host")?.name || "Host";
  const avatars = new Map(members.map((m) => [m.id, m.avatar]));
  const blockedIds = new Set(state.blocked.map((b) => b.id));
  const remaining = MAX_LENGTH - draft.length;
  const ended = event.date < today;
  // Room messages are deleted 3 days after the gathering (a pending safety report can keep them longer).
  const deleteOn = new Date(Date.parse(`${event.date}T00:00:00Z`) + 3 * 86400_000).toISOString().slice(0, 10);
  const deletedOn = event.messagesDeletedAt ? istDay(event.messagesDeletedAt) : "";
  const shut = Boolean(closed || deletedOn);

  return <section className="live-room">
    <header className="live-room-header">
      <button className="back" onClick={() => go("event")}>← Gathering</button>
      <div className="live-room-title">
        <h1>{event.title}</h1>
        <p>{dateLabel(event.date)} · {timeLabel(event.time)} IST · {members.length ? `${members.length} in this room` : "Room"}
          {connection !== "fallback" && <span className="live-connection" data-live={live || undefined}>{live ? "Live" : "Connecting…"}</span>}</p>
      </div>
      <button type="button" className="secondary live-room-details-toggle" aria-expanded={showDetails} aria-controls="room-details" onClick={() => setShowDetails((v) => !v)}>
        {showDetails ? "Hide details" : "Details"}
      </button>
    </header>
    {mine && !isHost && <PaymentNudge request={mine} hostName={hostName} onOpen={() => go("event")} />}

    <div className="live-room-layout">
      <div className="live-chat">
        {pinned && <div className="live-pinned" role="note" aria-label="Pinned message">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4h6l-1 5 3 3v2H7v-2l3-3ZM12 14v6" /></svg>
          <div><strong>Pinned by {hostName}</strong><p>{pinned.text}</p></div>
          {isHost && <button type="button" className="live-link-button" onClick={() => void moderate(pinned, "unpin")}>Unpin</button>}
        </div>}

        <div className="live-chat-scroll" ref={listRef} onScroll={onScroll}>
          {cursor && <div className="live-chat-older"><button type="button" className="secondary" disabled={loadingOlder} aria-busy={loadingOlder || undefined} onClick={() => void loadOlder()}>{loadingOlder ? "Loading…" : "Load earlier messages"}</button></div>}
          {deletedOn
            ? <p className="live-chat-start" role="note">Messages from this gathering were deleted on {dateLabel(deletedOn)}. Rooms keep their messages for 3 days after a gathering.</p>
            : !cursor && !loading && <p className="live-chat-start">This is the start of the room for <strong>{event.title}</strong>. Only the host and confirmed guests can see these messages. They&apos;re deleted 3 days after the gathering{today <= deleteOn ? `, on ${dateLabel(deleteOn)}` : ""}, so swap contact details if you&apos;d like to stay in touch.</p>}
          {loading && <p className="live-chat-start" role="status">Loading messages…</p>}
          {closed && <p className="live-chat-start" role="alert">This room is closed: {closed}</p>}

          {/* role="log" goes on a wrapper: on the <ol> itself it would remove the list semantics. */}
          <div role="log" aria-label={`Messages in ${event.title}`}>
          <ol className="live-messages-list">
            {rows.map((row) => row.kind === "day"
              ? <li key={row.key} className="live-day-separator"><span>{row.label}</span></li>
              : <MessageRow key={row.key} message={row.message} first={row.first} last={row.last} own={row.message.user === userId}
                  fromHost={row.message.user === event.host} canModerate={isHost} onAction={moderate}
                  avatar={avatars.get(row.message.user)} hidden={blockedIds.has(row.message.user)} />)}
            {pending.map((p) => <li key={p.clientId} className="live-msg live-msg--own live-msg--first live-msg--last" data-status={p.status}>
              <div className="live-msg-body">
                <div className="live-bubble">{p.text}</div>
                <div className="live-msg-meta">
                  {p.status === "sending" ? "Sending…" : <span className="live-msg-failed" role="alert">Not sent{p.error ? `: ${p.error}` : ""} · <button type="button" className="live-link-button" onClick={() => void send(p.text, p.clientId)}>Retry</button> · <button type="button" className="live-link-button" onClick={() => setPending((l) => l.filter((x) => x.clientId !== p.clientId))}>Remove</button></span>}
                </div>
              </div>
            </li>)}
          </ol>
          </div>

          {!loading && !messages.length && !pending.length && !shut && <div className="live-chat-empty">
            <p>{isHost ? "Say hello, and share anything guests should know before they arrive: what to bring, where to meet, who to ask for." : `Say hello to ${hostName} and the group. Introduce yourself or ask a question about the gathering.`}</p>
          </div>}
        </div>

        {unseen > 0 && <button type="button" className="live-new-messages" onClick={jumpToLatest}>{unseen} new {unseen === 1 ? "message" : "messages"} ↓</button>}
        {actionError && <p className="live-field-error live-chat-error" role="alert">{actionError}</p>}

        {!shut && event.date === today && <div className="live-quick-replies" role="group" aria-label="Quick messages">
          {(isHost ? HOST_QUICK : GUEST_QUICK).map((text) => <button key={text} type="button" onClick={() => void send(text)}>{text}</button>)}
        </div>}
        {!shut && <form className="live-composer" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <label htmlFor="room-composer" className="live-sr-only">Message {event.title}</label>
          <textarea id="room-composer" ref={composerRef} rows={1} value={draft} maxLength={MAX_LENGTH} placeholder={`Message ${isHost ? "your guests" : "the group"}…`}
            aria-describedby="room-composer-hint"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }} />
          <button type="submit" className="primary live-send" disabled={!draft.trim()} aria-label="Send message">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12l16-8-6 16-2.5-6.5Z" /></svg>
          </button>
          <p id="room-composer-hint" className="live-composer-hint">{remaining <= 200 ? `${remaining} characters left` : "Enter to send · Shift+Enter for a new line"}</p>
        </form>}
      </div>

      <aside id="room-details" className="live-room-aside" data-open={showDetails || undefined} aria-label="Gathering details">
        <section className="live-room-card">
          <h2>Details</h2>
          <dl>
            <div><dt>When</dt><dd>{dateLabel(event.date)} · {timeLabel(event.time)}–{timeLabel(event.end)} IST</dd></div>
            <div><dt>Where</dt><dd>{event.area}, {event.city}</dd></div>
            {event.meetingPoint && <div><dt>Meeting point</dt><dd>{event.meetingPoint}</dd></div>}
            <div><dt>Address</dt><dd>{event.address}</dd></div>
          </dl>
          {event.venuePoint && <VenueMap point={event.venuePoint} title={event.title} />}
          {event.date >= today && <AddToCalendar event={event} />}
          <div className="live-room-actions">
            {mine?.status === "approved" && <button className="secondary" onClick={() => go("pass")}>Entry pass</button>}
            {isHost && event.date === today && <button className="secondary" onClick={() => go("checkin")}>Door check-in</button>}
            {isHost && <button className="secondary" onClick={() => go("host", event.id)}>Manage guests</button>}
            {ended && <button className="secondary" onClick={() => go("reviews")}>Feedback</button>}
          </div>
          {mine?.status === "approved" && !mine.checkedIn && !ended && <CantMakeIt event={event} />}
        </section>
        <section className="live-room-card">
          <h2>In this room <span className="live-tab-count">{members.length}</span></h2>
          <ul className="live-members">
            {members.map((member) => <li key={member.id}>
              <Avatar name={member.name} id={member.id} src={member.avatar} />
              <a className="live-member-name" {...linkTo("person", member.id)}>{member.name}{member.id === userId ? " (you)" : ""}</a>
              {member.role === "host" && <span className="live-chip live-chip--attention">Host</span>}
              {isHost && member.role === "guest" && member.checkedIn && <span className="live-chip">Checked in</span>}
              {/* Only the host sees who has paid. */}
              {isHost && member.payment && MEMBER_PAYMENT[member.payment] && <span className={`live-chip${member.payment === "refund_failed" ? " live-chip--attention" : ""}`}>{MEMBER_PAYMENT[member.payment]}</span>}
            </li>)}
          </ul>
          {isHost && members.length <= 1 && <p className="live-hint">Guests appear here once you confirm them.</p>}
        </section>
        <p className="live-hint">{profile ? "Be kind. Hosts can remove messages, and you can report a concern from the gathering page." : ""}</p>
      </aside>
    </div>
  </section>;
}

function MessageRow({ message, first, last, own, fromHost, canModerate, onAction, avatar, hidden }: {
  message: Message; first: boolean; last: boolean; own: boolean; fromHost: boolean; canModerate: boolean;
  onAction: (message: Message, action: "pin" | "unpin" | "delete") => void;
  avatar?: string;
  /** From someone the reader blocked: the text isn't shown. */
  hidden: boolean;
}) {
  const menuRef = useRef<HTMLDetailsElement>(null);
  const name = own ? "You" : message.senderName || (fromHost ? "Host" : "Guest");
  const canDelete = !message.deleted && (own || canModerate);
  const canPin = !message.deleted && canModerate;
  const act = (action: "pin" | "unpin" | "delete") => { if (menuRef.current) menuRef.current.open = false; onAction(message, action); };

  return <li className={`live-msg${own ? " live-msg--own" : ""}${first ? " live-msg--first" : ""}${last ? " live-msg--last" : ""}`}>
    {!own && <div className="live-msg-avatar">{first && <Avatar name={name} id={message.user} src={avatar} />}</div>}
    <div className="live-msg-body">
      {first && <div className="live-msg-head">
        {!own && <strong>{name}</strong>}
        {fromHost && <span className="live-chip live-chip--attention">Host</span>}
        <time dateTime={message.createdAt} title={fullTime(message.createdAt)}>{istTime(message.createdAt)}</time>
        {message.pinnedAt && <span className="live-chip">Pinned</span>}
      </div>}
      <div className="live-bubble-row">
        <div className={`live-bubble${message.deleted || hidden ? " live-bubble--deleted" : ""}`} title={first ? undefined : fullTime(message.createdAt)}>
          {message.deleted ? (message.removedByHost ? "Removed by the host" : "Message deleted") : hidden ? "Hidden: you blocked this person" : message.text}
        </div>
        {(canDelete || canPin) && <details className="live-msg-menu" ref={menuRef} onKeyDown={(e) => { if (e.key === "Escape" && menuRef.current) { menuRef.current.open = false; menuRef.current.querySelector("summary")?.focus(); } }}>
          <summary aria-label={`Actions for message from ${name}`}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></svg></summary>
          <div className="live-msg-menu-list">
            {canPin && (message.pinnedAt
              ? <button type="button" onClick={() => act("unpin")}>Unpin</button>
              : <button type="button" onClick={() => act("pin")}>Pin to top</button>)}
            {canDelete && <button type="button" className="live-danger-text" onClick={() => act("delete")}>{own ? "Delete" : "Remove"}</button>}
          </div>
        </details>}
      </div>
    </div>
  </li>;
}

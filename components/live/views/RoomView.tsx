"use client";

import Avatar from "@/components/live/Avatar";
import { Icon } from "@/components/live/Art";
import Cover, { DateBlock } from "@/components/ui/Cover";
import Faces from "@/components/live/Faces";
import CantMakeIt from "@/components/live/CantMakeIt";
import ReportForm from "@/components/live/ReportForm";
import AddToCalendar from "@/components/live/AddToCalendar";
import VenueMap from "@/components/live/VenueMap";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Message, Payment, RoomMember } from "@/types/domain";
import { dateLabel, timeLabel } from "@/lib/formatters";
import { useLive } from "@/components/live/LiveContext";
import { liveAuth, livePost, liveRequest } from "@/lib/api/live";
import { PaymentNudge } from "@/components/live/Payments";
import { eventHasStarted } from "@/lib/live-flow";
import { isNetworkError } from "@/lib/offline";
import { linkParts, roomClosedReason } from "@/lib/room";
import type { Report } from "@/lib/report-reasons";

const MEMBER_PAYMENT: Partial<Record<Payment["status"], string>> = {
  due: "Not paid yet", received: "Paid", "pay-at-venue": "Pays at the venue", refund_due: "Refund owed", refund_failed: "Refund failed",
};

type Page = { items: Message[]; nextCursor?: string | null; syncToken: string; pinned?: Message | null };
/** What someone was typing, kept while they look at their pass or the gathering. Gone when the page closes. */
const drafts = new Map<string, string>();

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
  const { event, eventLoading, hasRoom, mine, isHost, userId, profile, signedIn, go, linkTo, goThroughProfile, today, nowTime, state, setNotice } = useLive();
  const eventId = event?.id;
  const [messages, setMessages] = useState<Message[]>([]);
  const [pinned, setPinned] = useState<Message | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [pending, setPending] = useState<Pending[]>([]);
  const draftKey = `${userId}:${eventId}`;
  const [draft, setDraftText] = useState(() => drafts.get(draftKey) || "");
  const setDraft = (text: string) => { setDraftText(text); if (text) drafts.set(draftKey, text); else drafts.delete(draftKey); };
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [closed, setClosed] = useState<string | null>(null);
  const [unseen, setUnseen] = useState(0);
  const [showDetails, setShowDetails] = useState(false);
  const [actionError, setActionError] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  /** Checks for new messages that failed in a row. One is a blip; several mean the reader should know. */
  const [missed, setMissed] = useState(0);
  const [quickSent, setQuickSent] = useState<string[]>([]);
  const listRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const syncToken = useRef<string | null>(null);
  const atBottom = useRef(true);
  const listHeight = useRef(0);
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

  /** Closes the room if that's what the error means. Otherwise the caller decides what to say. */
  const closesRoom = (error: unknown) => {
    const reason = isNetworkError(error) ? null : roomClosedReason((error as Error).message || "");
    if (reason) setClosed(reason);
    return Boolean(reason);
  };

  // First load: the latest page, the pinned message and who is in the room.
  useEffect(() => {
    setMessages([]); setPinned(null); setCursor(null); setPending([]); setClosed(null);
    syncToken.current = null; oldestLoaded.current = null;
    setDraftText(drafts.get(draftKey) || "");
    if (!eventId || !hasRoom) { setLoading(false); return; }
    let active = true;
    setLoading(true); setLoadFailed(false); setMissed(0);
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
      .catch((error) => { if (active && !closesRoom(error)) setLoadFailed(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [eventId, hasRoom, attempt]);
  useEffect(() => {
    if (!loadFailed) return;
    const again = () => setAttempt((n) => n + 1);
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [loadFailed]);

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
        setMissed(0);
      } catch (error) {
        if (!closesRoom(error)) setMissed((n) => n + 1);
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
      .on("broadcast", { event: "closed" }, () => setClosed(roomClosedReason("cancelled")));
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
    // A scroll caused by the room changing size isn't the reader scrolling up; the size watcher deals with it.
    if (!list || list.clientHeight !== listHeight.current) return;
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
    setLoadingOlder(true); setActionError("");
    try {
      const page = await liveRequest<Page>(`/events/${encodeURIComponent(eventId)}/messages?${new URLSearchParams({ before: cursor })}`);
      preserveFrom.current = listRef.current?.scrollHeight ?? null;
      oldestLoaded.current = page.items[0]?.createdAt || oldestLoaded.current;
      merge(page.items);
      setCursor(page.nextCursor || null);
    } catch (error) { if (!closesRoom(error)) setActionError("Earlier messages couldn't be loaded. Try again."); }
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
      setPending((list) => list.map((p) => p.clientId === clientId ? { ...p, status: "failed", error: isNetworkError(error) ? "you're offline" : (error as Error).message } : p));
      closesRoom(error);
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
    setActionError("");
    try {
      const updated = await liveRequest<Message>(`/events/${encodeURIComponent(eventId)}/messages/${encodeURIComponent(message.id)}`, { method: "PATCH", body: JSON.stringify({ action }) });
      merge([updated]);
      if (action === "unpin") setPinned(null);
    } catch (error) { setActionError(isNetworkError(error) ? "That didn't work because you're offline. Try again when you're back." : (error as Error).message); }
  };

  const report = async (message: Message, details: Report) => {
    try { await livePost(`/people/${encodeURIComponent(message.user)}/report`, { ...details, messageId: message.id }); } catch { return false; }
    setNotice("Report sent. Only our team sees it. You can also block them from their profile.");
    return true;
  };

  // Grow the composer with its content, up to about five lines.
  useLayoutEffect(() => {
    const box = composerRef.current;
    if (!box) return;
    box.style.height = "auto";
    box.style.height = `${Math.min(box.scrollHeight, 140)}px`;
  }, [draft]);

  // On phones the room fills the space above the keyboard, which browsers report only here.
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const root = document.documentElement.style;
    const fit = () => {
      if (view.scale > 1.01) return; // Zoomed in to read: leave the layout alone.
      root.setProperty("--view-top", `${view.offsetTop}px`); root.setProperty("--view-height", `${view.height}px`);
    };
    fit();
    view.addEventListener("resize", fit); view.addEventListener("scroll", fit);
    return () => { view.removeEventListener("resize", fit); view.removeEventListener("scroll", fit); root.removeProperty("--view-top"); root.removeProperty("--view-height"); };
  }, []);

  // Whatever changes the chat's height (keyboard, pinned message, a growing draft), the newest message stays in view.
  const inRoom = Boolean(event && hasRoom);
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const watch = new ResizeObserver(() => { listHeight.current = list.clientHeight; if (atBottom.current) list.scrollTop = list.scrollHeight; });
    watch.observe(list);
    return () => watch.disconnect();
  }, [inRoom]);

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
    const host = event?.hostInfo?.name.split(" ")[0] || "the host";
    const [title, text] = eventLoading ? ["Opening the room", ""]
      : !profile && !signedIn ? ["This room is private", "Sign in to see it. Rooms are for the host and confirmed guests."]
      : !event ? ["Room not found", "The link may be incomplete, or the gathering was removed."]
      : event.status === "cancelled" ? ["This room is closed", "The gathering was cancelled."]
      : mine?.status === "pending" ? ["Not open to you yet", `The room opens as soon as ${host} says yes.`]
      : mine?.status === "waitlisted" ? ["Not open to you yet", "The room opens if you move up from the waitlist and get a place."]
      : ["This room is private", "Only the host and confirmed guests can see it."];
    return <section className="mf disc-empty" aria-busy={eventLoading || undefined}>
      <h1>{title}</h1>
      {text && <p>{text}</p>}
      {eventLoading ? null
        : !profile && !signedIn ? <button className="mf-btn" onClick={() => goThroughProfile("room")}>Sign in</button>
        : event ? <a className="mf-btn mf-btn--quiet" {...linkTo("event", event.id)}>See the gathering</a>
        : <a className="mf-btn mf-btn--quiet" {...linkTo("plans")}>My gatherings</a>}
    </section>;
  }

  const hostName = (members.find((m) => m.role === "host")?.name || event.hostInfo?.name || "the host").split(" ")[0];
  const avatars = new Map(members.map((m) => [m.id, m.avatar]));
  const blockedIds = new Set(state.blocked.map((b) => b.id));
  const remaining = MAX_LENGTH - draft.length;
  const ended = event.date < today;
  // Room messages are deleted 3 days after the gathering (a pending safety report can keep them longer).
  const deleteOn = new Date(Date.parse(`${event.date}T00:00:00Z`) + 3 * 86400_000).toISOString().slice(0, 10);
  const deletedOn = event.messagesDeletedAt ? istDay(event.messagesDeletedAt) : "";
  const shut = Boolean(closed || deletedOn);
  const quick = (isHost ? HOST_QUICK : GUEST_QUICK).filter((text) => !quickSent.includes(text));
  const revealed = !event.address.startsWith("Exact address is shared");
  const place = `${event.area}${event.city && event.city !== event.area ? `, ${event.city}` : ""}`;
  const quiet = "mf-btn mf-btn--quiet mf-btn--small";

  return <section className="mf rm" data-details={showDetails || undefined} onKeyDown={(e) => { if (e.key === "Escape") setShowDetails(false); }}>
    <header className="rm-head">
      <a className="ev-round" {...(isHost ? linkTo("host", event.id) : linkTo("plans"))}><Icon name="back" /><span className="live-sr-only">{isHost ? "Host studio" : "My gatherings"}</span></a>
      <a className="rm-title" {...linkTo("event", event.id)}>
        <Cover event={event} thumbnail />
        <span><h1>{event.title}</h1>
          <span>{dateLabel(event.date)}, {timeLabel(event.time)}{members.length > 0 && <span className="rm-count"> · {members.length} {members.length === 1 ? "person" : "people"}</span>}</span></span>
      </a>
      <button type="button" className={`${quiet} rm-toggle`} aria-expanded={showDetails} aria-controls="room-details" onClick={() => setShowDetails((v) => !v)}>{showDetails ? "Chat" : "Details"}</button>
    </header>
    {mine && !isHost && <PaymentNudge request={mine} hostName={hostName} onOpen={() => go("event")} />}

    <div className="rm-body">
      <div className="rm-chat">
        {pinned && <Pinned key={pinned.id} text={pinned.text} by={isHost ? "you" : hostName} onUnpin={isHost ? () => void moderate(pinned, "unpin") : undefined} />}

        <div className="rm-scroll" ref={listRef} onScroll={onScroll}>
          {cursor && <div className="rm-older"><button type="button" className={quiet} disabled={loadingOlder} aria-busy={loadingOlder || undefined} onClick={() => void loadOlder()}>{loadingOlder ? "Loading" : "Load earlier messages"}</button></div>}
          {deletedOn
            ? <p className="rm-note" role="note">Messages from this gathering were deleted on {dateLabel(deletedOn)}. Rooms keep their messages for 3 days after a gathering.</p>
            : !cursor && !loading && !loadFailed && !closed && <p className="rm-note">Only the host and confirmed guests can see these messages. They&apos;re deleted 3 days after the gathering{today <= deleteOn ? `, on ${dateLabel(deleteOn)}` : ""}, so swap contact details if you&apos;d like to stay in touch.</p>}
          {loading && <p className="rm-note" role="status">Loading messages</p>}
          {closed && <p className="rm-note" role="alert"><strong>{closed}</strong></p>}
          {loadFailed && <div className="rm-hello" role="alert"><h2>Messages didn&apos;t load</h2><p>Check your connection. Nothing has been lost.</p>
            <button type="button" className={quiet} onClick={() => setAttempt((n) => n + 1)}>Try again</button></div>}

          {!loading && !loadFailed && !messages.length && !pending.length && !shut && <div className="rm-hello">
            <h2>Say hello</h2>
            <p>{isHost ? "Tell your guests what to bring, where to meet and who to ask for." : `Introduce yourself to ${hostName} and the group, or ask about the gathering.`}</p>
            <Faces members={members} />
          </div>}

          {/* role="log" goes on a wrapper: on the <ol> itself it would remove the list semantics. */}
          <div role="log" aria-label={`Messages in ${event.title}`}>
            <ol>
              {rows.map((row) => row.kind === "day"
                ? <li key={row.key} className="rm-day">{row.label}</li>
                : <MessageRow key={row.key} message={row.message} first={row.first} last={row.last} own={row.message.user === userId}
                    fromHost={row.message.user === event.host} canModerate={isHost && !shut} onAction={moderate} onReport={report} person={linkTo("person", row.message.user)}
                    avatar={avatars.get(row.message.user)} hidden={blockedIds.has(row.message.user)} />)}
              {pending.map((p) => <li key={p.clientId} className="rm-msg" data-own data-first data-last data-status={p.status}>
                <div className="rm-msg-body">
                  <div className="rm-bubble">{p.text}</div>
                  {p.status === "sending" ? <p className="rm-msg-state">Sending</p>
                    : <div className="rm-msg-state" role="alert"><p>Not sent{p.error ? `: ${p.error}` : ""}</p>
                      <button type="button" className={quiet} onClick={() => void send(p.text, p.clientId)}>Retry</button>
                      <button type="button" className={quiet} onClick={() => setPending((l) => l.filter((x) => x.clientId !== p.clientId))}>Remove</button></div>}
                </div>
              </li>)}
            </ol>
          </div>
        </div>

        <div className="rm-foot">
          {unseen > 0 && <button type="button" className="rm-new" onClick={jumpToLatest}>{unseen} new {unseen === 1 ? "message" : "messages"}</button>}
          {actionError && <p className="mf-error" role="alert">{actionError}</p>}
          {missed >= 3 && !shut && <p className="mf-hint" role="status">New messages aren&apos;t coming through. Still trying.</p>}

          {!shut && !loadFailed && event.date === today && quick.length > 0 && <div className="rm-quick" role="group" aria-label="Quick messages">
            {quick.map((text) => <button key={text} type="button" className="mf-chip" onClick={() => { setQuickSent((all) => [...all, text]); void send(text); }}>{text}</button>)}
          </div>}
          {!shut && !loadFailed && <form className="rm-composer" onSubmit={(e) => { e.preventDefault(); submit(); }}>
            <label htmlFor="room-composer" className="live-sr-only">Message {event.title}</label>
            <textarea id="room-composer" ref={composerRef} rows={1} value={draft} maxLength={MAX_LENGTH} placeholder={isHost ? "Message your guests" : "Message the group"}
              aria-describedby="room-composer-hint"
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                // Touch keyboards have no Shift+Enter, so there Enter starts a new line and the button sends.
                if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || window.matchMedia("(pointer: coarse)").matches) return;
                e.preventDefault(); submit();
              }} />
            <button type="submit" className="mf-btn rm-send" disabled={!draft.trim()} aria-label="Send message" onPointerDown={(e) => e.preventDefault()}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V5M5.5 11.5 12 5l6.5 6.5" /></svg>
            </button>
            <p id="room-composer-hint" className="mf-hint" data-counting={remaining <= 200 || undefined}>{remaining <= 200 ? `${remaining} characters left` : "Enter to send, Shift+Enter for a new line"}</p>
          </form>}
        </div>
      </div>

      <aside id="room-details" className="rm-details" aria-label="Gathering details">
        <section>
          <div className="rm-when"><DateBlock date={event.date} /><p><strong>{timeLabel(event.time)}–{timeLabel(event.end)}</strong><br />{place}</p></div>
          {event.meetingPoint && <p>Meet at {event.meetingPoint}</p>}
          <p className="rm-address"><Icon name={revealed ? "pin" : "lock"} /><span>{revealed ? event.address : "The exact address shows here on the day"}</span></p>
          {event.venuePoint && <VenueMap point={event.venuePoint} title={event.title} />}
          <div className="ev-buttons">
            {mine?.status === "approved" && <button type="button" className={quiet} onClick={() => go("pass")}><Icon name="ticket" />Entry pass</button>}
            {isHost && event.date === today && <button type="button" className={quiet} onClick={() => go("checkin")}>Door check-in</button>}
            {isHost && <button type="button" className={quiet} onClick={() => go("host", event.id)}>Manage guests</button>}
            {ended && (isHost || mine?.checkedIn) && <button type="button" className={quiet} onClick={() => go("reviews")}>Feedback</button>}
          </div>
          {event.date >= today && <AddToCalendar event={event} />}
        </section>
        <section>
          <h2>Who&apos;s in</h2>
          <ul className="rm-people">
            {members.map((member) => {
              // Only the host sees who has arrived and who has paid.
              const facts = [member.role === "host" && "Host", isHost && member.role === "guest" && member.checkedIn && "Checked in", isHost && member.payment && MEMBER_PAYMENT[member.payment]].filter(Boolean).join(", ");
              return <li key={member.id}>
                <Avatar name={member.name} id={member.id} src={member.avatar} />
                <span><a {...linkTo("person", member.id)}>{member.name}{member.id === userId ? " (you)" : ""}</a>{facts && <small>{facts}</small>}</span>
              </li>;
            })}
          </ul>
          {isHost && members.length <= 1 && <p className="mf-hint">Guests appear here once you confirm them.</p>}
        </section>
        <section>
          <p className="mf-hint">Someone making you uncomfortable? Press the three dots next to their message to report it, or open their profile to block them.</p>
          {mine?.status === "approved" && !mine.checkedIn && !eventHasStarted(event.date, event.time, today, nowTime) && <CantMakeIt event={event} />}
        </section>
      </aside>
    </div>
  </section>;
}

/** The host's pinned message. Long ones open in place, so nothing important is cut off for good. */
function Pinned({ text, by, onUnpin }: { text: string; by: string; onUnpin?: () => void }) {
  const [open, setOpen] = useState(false);
  // Whether the short version leaves anything out depends on the screen, so measure it.
  const [cut, setCut] = useState(false);
  const box = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (open || !box.current) return;
    const watch = new ResizeObserver(([entry]) => setCut(entry.target.scrollHeight > entry.target.clientHeight + 2));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, [open, text]);
  const long = open || cut;
  return <div className="rm-pinned" role="note" aria-label="Pinned message">
    <p><strong>Pinned by {by}</strong></p>
    <p ref={box} className="rm-pinned-text" data-open={open || undefined}><LinkedText text={text} /></p>
    {(long || onUnpin) && <div>
      {long && <button type="button" className="live-link-button" aria-expanded={open} onClick={() => setOpen((v) => !v)}>{open ? "Show less" : "Show all"}</button>}
      {onUnpin && <button type="button" className="live-link-button" onClick={onUnpin}>Unpin</button>}
    </div>}
  </div>;
}

function LinkedText({ text }: { text: string }) {
  return <>{linkParts(text).map((part, i) => part.href
    ? <a key={i} href={part.href} target="_blank" rel="noopener noreferrer nofollow">{part.text}<span className="live-sr-only"> (opens in a new tab)</span></a>
    : part.text)}</>;
}

function MessageRow({ message, first, last, own, fromHost, canModerate, onAction, onReport, person, avatar, hidden }: {
  message: Message; first: boolean; last: boolean; own: boolean; fromHost: boolean; canModerate: boolean;
  onAction: (message: Message, action: "pin" | "unpin" | "delete") => void;
  onReport: (message: Message, details: Report) => Promise<boolean>;
  /** The sender's profile, where they can be followed, blocked or reported. */
  person: { href: string; onClick: (e: React.MouseEvent) => void };
  avatar?: string;
  /** From someone the reader blocked: the text isn't shown. */
  hidden: boolean;
}) {
  const [step, setStep] = useState<"closed" | "actions" | "confirm" | "report">("closed");
  const menu = useRef<HTMLButtonElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (step === "closed") return;
    actions.current?.querySelector("button")?.focus({ preventScroll: true });
    actions.current?.scrollIntoView({ block: "nearest" });
  }, [step]);
  const name = own ? "You" : message.senderName || (fromHost ? "Host" : "Guest");
  const canDelete = !message.deleted && (own || canModerate);
  const canPin = !message.deleted && canModerate;
  const canReport = !own; // Deleted ones too: someone can take back what they wrote, but not hide it from us.
  const canAct = canDelete || canPin || canReport;
  const close = () => { setStep("closed"); menu.current?.focus(); };
  const act = (action: "pin" | "unpin" | "delete") => { close(); onAction(message, action); };
  const small = "mf-btn mf-btn--quiet mf-btn--small";

  return <li className="rm-msg" data-own={own || undefined} data-first={first || undefined} data-last={last || undefined}>
    {!own && <div className="rm-msg-avatar">{first && <Avatar name={name} id={message.user} src={avatar} />}</div>}
    <div className="rm-msg-body">
      {(first || message.pinnedAt) && <div className="rm-msg-head">
        {first && !own && <a {...person}>{name}</a>}
        {first && fromHost && !own && <span className="rm-host">Host</span>}
        {first && <time dateTime={message.createdAt} title={fullTime(message.createdAt)}>{istTime(message.createdAt)}</time>}
        {message.pinnedAt && <span>Pinned</span>}
      </div>}
      <div className="rm-bubble-row">
        <div className="rm-bubble" data-gone={message.deleted || hidden || undefined} title={first ? undefined : fullTime(message.createdAt)}>
          {message.deleted ? (message.removedByHost ? "Removed by the host" : "Message deleted") : hidden ? "Hidden: you blocked this person" : <LinkedText text={message.text} />}
        </div>
        {canAct && <button ref={menu} type="button" className="rm-menu" aria-label={`Actions for message from ${name}`} aria-expanded={step !== "closed"} onClick={() => setStep((s) => s === "closed" ? "actions" : "closed")}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></svg>
        </button>}
      </div>
      {step !== "closed" && canAct && <div ref={actions} className="rm-actions" role="group" aria-label={step === "confirm" ? "Delete for everyone?" : step === "report" ? "Report this message" : "Actions"} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } }}>
        {step === "actions" ? <>
          {canPin && <button type="button" className={small} onClick={() => act(message.pinnedAt ? "unpin" : "pin")}>{message.pinnedAt ? "Unpin" : "Pin to top"}</button>}
          {canDelete && <button type="button" className={`${small} ca-open`} onClick={() => setStep("confirm")}>{own ? "Delete" : "Remove"}</button>}
          {canReport && <button type="button" className={small} onClick={() => setStep("report")}>Report</button>}
        </> : step === "report" ? <ReportForm about="person" hint={`We'll see this message. We don't tell ${name.split(" ")[0]}.`} onCancel={close}
          onSend={async (details) => { const sent = await onReport(message, details); if (sent) close(); return sent; }} /> : <>
          <p>{own ? "Delete this for everyone?" : `Remove ${name.split(" ")[0]}'s message for everyone?`}</p>
          <button type="button" className="mf-btn mf-btn--danger mf-btn--small" onClick={() => act("delete")}>{own ? "Yes, delete it" : "Yes, remove it"}</button>
          <button type="button" className={small} onClick={close}>Keep it</button>
        </>}
      </div>}
    </div>
  </li>;
}

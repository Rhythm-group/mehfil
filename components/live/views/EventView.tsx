"use client";

import { FriendClaim, FriendInvite, readFriendInvite } from "@/components/live/PlusOne";
import CantMakeIt from "@/components/live/CantMakeIt";
import ShareCard from "@/components/live/ShareCard";
import AddToCalendar from "@/components/live/AddToCalendar";
import HostCard from "@/components/live/HostInfo";
import ReportForm from "@/components/live/ReportForm";
import VenueMap from "@/components/live/VenueMap";
import { useEffect, useState } from "react";
import { dayBlock, timeLabel } from "@/lib/formatters";
import { useLive } from "@/components/live/LiveContext";
import { livePost, liveRequest } from "@/lib/api/live";
import { eventHasStarted, profileIsComplete, requestStatusText } from "@/lib/live-flow";
import { priceText } from "@/components/live/listing";
import { Icon, SeatDots } from "@/components/live/Art";
import Faces from "@/components/live/Faces";
import JoinSheet, { joinLabel } from "@/components/live/JoinSheet";
import YoureIn from "@/components/live/YoureIn";
import Cover from "@/components/ui/Cover";
import { priceLabel } from "@/components/ui/GatheringCard";
import type { Request, RoomMember } from "@/types/domain";
import CopyInviteButton from "@/components/live/CopyInviteButton";
import { GuestPayment } from "@/components/live/Payments";

type Quota = { totalCapacity: number; totalTaken: number; availableSpots: number };

export default function EventView() {
  const { event, eventLoading, mine, isHost, profile, busy, run, go, linkTo, goThroughProfile, inviteJoin, today, nowTime, state, section, route, hasRoom } = useLive();
  const [quota, setQuota] = useState<Quota | null>(null);
  // A +1 invite code from the link, kept through signing in.
  const [friendToken, setFriendToken] = useState(() => typeof window === "undefined" ? "" : readFriendInvite(route.id));

  useEffect(() => {
    if (!event) { setQuota(null); return; }
    liveRequest<Quota>(`/events/${encodeURIComponent(event.id)}/quota`).then(setQuota).catch(() => setQuota(null));
  }, [event?.id, state.requests.length]);

  // Who's coming is for the host and confirmed guests only; the server refuses everyone else.
  const [members, setMembers] = useState<RoomMember[]>([]);
  useEffect(() => {
    if (!event || !hasRoom) { setMembers([]); return; }
    liveRequest<{ members: RoomMember[] }>(`/events/${encodeURIComponent(event.id)}/room`).then((r) => setMembers(r.members || [])).catch(() => setMembers([]));
  }, [event?.id, hasRoom]);
  // While a +1 invite is waiting, accepting it is the main action, not asking separately.
  const [inviteUsable, setInviteUsable] = useState(true);
  const [joining, setJoining] = useState(false);
  const [reported, setReported] = useState(false);

  if (!event) {
    return eventLoading ? <p role="status" className="live-hint">Loading gathering…</p>
      : <section className="mf"><div className="disc-empty">
        <img className="empty-photo" src="/images/landing/sketch.webp" alt="" />
        <h1>Gathering not found</h1>
        <p>It may have been removed, or the link may be incomplete. Ask the person who shared it, or find another one.</p>
        <a className="mf-btn" {...linkTo("discover")}>See what&apos;s on</a>
      </div></section>;
  }

  const started = eventHasStarted(event.date, event.time, today, nowTime);
  const activeMine = mine && ["pending", "approved", "waitlisted"].includes(mine.status) ? mine : undefined;
  // Host tools appear when the host came from Host studio; from Discover they see the guest view.
  const hostTools = isHost && section === "host";
  const minAge = Math.max(event.conditions?.minAge || 0, event.adultsOnly ? 18 : 0);
  const eligibility = [minAge ? `${minAge} and over` : "", event.conditions?.studentsOnly ? "Students" : "", event.conditions?.womenOnly ? "Women" : ""].filter(Boolean);
  const cancelled = event.status === "cancelled";
  const full = quota ? quota.availableSpots <= 0 : event.spotsLeft === 0;
  const approved = mine?.status === "approved" && !cancelled;
  const payDue = approved && mine.payment?.status === "due";
  const canJoin = !cancelled && !started && !isHost && (!mine || mine.status === "cancelled");
  const hostName = event.hostInfo?.name.split(" ")[0] || "the host";
  const { weekday, day } = dayBlock(event.date);
  const longDate = new Date(`${event.date}T12:00:00+05:30`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" });
  const revealed = !event.address.startsWith("Exact address is shared");
  const back = hostTools ? { ...linkTo("host", event.id), label: "Guest list" } : { ...linkTo("discover"), label: "All gatherings" };

  const claiming = Boolean(friendToken) && inviteUsable && canJoin;
  const main = `mf-btn${claiming ? " mf-btn--quiet" : ""}`;

  // The one action for this visitor. On phones it stays at the bottom of the screen with the price.
  const action = canJoin
    ? !profile ? <button className={main} onClick={() => goThroughProfile("event", event.id)}>Sign in to join</button>
      : !profileIsComplete(profile) ? <button className={main} onClick={() => goThroughProfile("event", event.id)}>Complete profile</button>
      : <button className={main} onClick={() => setJoining(true)}>{joinLabel(event, full)}</button>
    : approved && !isHost ? <>
      <button className={`mf-btn${payDue ? " mf-btn--quiet" : ""}`} onClick={() => go("room", event.id)}><Icon name="chat" />Open room</button>
      <button className="mf-btn mf-btn--quiet" onClick={() => go("pass", event.id)}><Icon name="ticket" />Entry pass</button>
    </> : null;

  return <article className="mf ev">
    <div className="ev-photo">
      <Cover event={event} />
      <a className="ev-round ev-back" href={back.href} onClick={back.onClick}><Icon name="back" /><span>{back.label}</span></a>
      {!hostTools && <CopyInviteButton eventId={event.id} title={event.title} icon />}
    </div>

    <div className="ev-main">
      <header className="ev-title">
        <h1>{event.title}</h1>
        <p>{event.category} in {event.area}{event.city && event.city !== event.area ? `, ${event.city}` : ""}</p>
        {!event.photo && <p className="mf-hint">The host hasn&apos;t added a photo, so this one is just an example.</p>}
      </header>

      {cancelled ? <p className="ev-status" data-bad><strong>This gathering was cancelled by the host.</strong></p>
        : mine && mine.status !== "cancelled" && !isHost ? <GuestStatus mine={mine} started={started} hostName={hostName} payDue={payDue} />
        : started && !isHost ? <p className="ev-status"><strong>This gathering has started.</strong> New requests are closed.</p>
        : inviteJoin && canJoin ? <p className="ev-status"><strong>You were invited to this gathering.</strong> Have a look, then {profile ? "ask for a place" : "sign in to ask for a place"}.</p> : null}
      {mine?.payment && !isHost && <div id="payment"><GuestPayment event={event} request={mine} /></div>}
      {friendToken && !activeMine && !isHost && !cancelled && !started && <FriendClaim event={event} token={friendToken} onDone={() => setFriendToken("")} onInvalid={() => setInviteUsable(false)} />}

      {hostTools && !cancelled && <section className="ev-host-tools" aria-label="Your gathering">
        {quota?.totalTaken === 0 && <p className="ev-status"><strong>Your gathering is live.</strong> Share the link with friends or in your community groups to get your first guests.</p>}
        <div className="ev-buttons">
          <CopyInviteButton eventId={event.id} title={event.title} primary />
          <button className="mf-btn mf-btn--quiet" onClick={() => go("host", event.id)}>Manage guest list</button>
          {!started && <ShareCard event={event} kind="hosting" />}
        </div>
      </section>}
      {isHost && !hostTools && !cancelled && <p className="ev-status">You&apos;re hosting this gathering. <a {...linkTo("host", event.id)}>Manage it in Host studio</a></p>}

      <div className="ev-facts">
        <div>
          <time className="ev-date" dateTime={event.date} aria-hidden="true"><small>{weekday}</small><b>{day}</b></time>
          <p><strong>{longDate}</strong><br />{timeLabel(event.time)}–{timeLabel(event.end)} IST</p>
        </div>
        <div>
          <span className="ev-fact-icon"><Icon name={revealed ? "pin" : "lock"} size={24} /></span>
          <p><strong>{event.area}{event.city && event.city !== event.area ? `, ${event.city}` : ""}</strong>
            {event.meetingPoint && <><br />Meet at {event.meetingPoint}</>}
            <br />{revealed ? event.address : "The exact address shows here on the day, once you have a place"}</p>
        </div>
      </div>
      {event.venuePoint && <VenueMap point={event.venuePoint} title={event.title} />}

      {event.hostInfo && <HostCard host={event.hostInfo} hostId={event.host} profile={linkTo("person", event.host)} />}

      {quota && <div className="ev-places">
        <SeatDots taken={quota.totalTaken} total={quota.totalCapacity} />
        <p><strong>{quota.totalTaken} going</strong>, {quota.availableSpots > 0 ? `${quota.availableSpots} of ${quota.totalCapacity} places left` : "and it's full. New requests join the waitlist"}</p>
        <Faces members={members} />
      </div>}

      <section><h2>What you&apos;ll do</h2><p className="ev-description">{event.description}</p></section>
      <section><h2>Good to know</h2><dl className="ev-know">
        {eligibility.length > 0 && <div><dt>Who it&apos;s for</dt><dd>{eligibility.join(", ")}</dd></div>}
        <div><dt>Price</dt><dd>{priceText(event.priceInr, event.paymentMode)}{event.priceInr && event.includes ? `. Includes ${event.includes}.` : ""}</dd></div>
        <div><dt>Joining</dt><dd>{event.joinMode === "open" ? "Places are confirmed straight away" : `${hostName === "the host" ? "The host" : hostName} says yes to each guest`}</dd></div>
        <div><dt>House rules</dt><dd>{event.rules}</dd></div>
      </dl></section>

      {approved && !isHost && (!started || !mine.checkedIn) && <section className="ev-going"><h2>Before you go</h2>
        {!started && !mine.companionOf && <FriendInvite event={event} mine={mine} />}
        {!started && <AddToCalendar event={event} />}
        {!mine.checkedIn && <div className="ev-buttons"><ShareCard event={event} kind="going" firstName={profile?.name && profile.name !== "New member" ? profile.name.split(" ")[0] : undefined} /><CantMakeIt event={event} /></div>}
      </section>}
      {activeMine && !approved && !isHost && !started && !cancelled && <div className="ev-buttons">
        {!activeMine.companionOf && <FriendInvite event={event} mine={activeMine} />}
        <CantMakeIt event={event} />
      </div>}

      {profile && <details className="ev-report"><summary>Report a safety concern</summary>
        {reported ? <p className="ev-status" role="status">Report sent. Our team reviews every report privately.</p>
          : <ReportForm about="gathering" hint="Only our team reads this." onSend={async (report) => {
            try { await livePost(`/events/${event.id}/reports`, report); } catch { return false; }
            setReported(true);
            return true;
          }} />}
      </details>}
    </div>

    <aside className="ev-act" data-cta={action ? "" : undefined} aria-label="Price and joining">
      {!(approved && !isHost) && <p className="ev-price"><strong>{priceLabel(event)}</strong>{event.priceInr ? <span>{event.paymentMode === "online" ? "Pay online" : event.paymentMode === "deposit" ? "Half now, half there" : "Pay at the venue"}</span> : <span>{full ? "Full" : event.area}</span>}</p>}
      {action && <div className="ev-act-buttons">{action}</div>}
    </aside>

    {joining && canJoin && <JoinSheet event={event} full={full} onClose={() => setJoining(false)} />}
    {approved && !isHost && !payDue && !started && !mine.checkedIn && <YoureIn event={event} request={mine} members={members} />}
  </article>;
}

/** Where this guest stands, in one or two sentences. */
function GuestStatus({ mine, started, hostName, payDue }: { mine: Request; started: boolean; hostName: string; payDue: boolean }) {
  if (["pending", "waitlisted"].includes(mine.status) && started) return <p className="ev-status"><strong>This gathering has started</strong> and your place was not confirmed.</p>;
  if (mine.status === "pending") return <p className="ev-status"><strong>Waiting for {hostName} to say yes.</strong> You&apos;ll see the answer here and in My gatherings.</p>;
  if (mine.status === "waitlisted") return <p className="ev-status"><strong>You&apos;re on the waitlist.</strong> If a place opens, this page updates by itself.</p>;
  if (mine.status === "declined" || mine.status === "removed") return <p className="ev-status"><strong>{requestStatusText(mine)}.</strong> This request is closed, but there are other gatherings to join.</p>;
  if (payDue) return null; // The payment card says what to do.
  return <p className="ev-status" data-good><Icon name="check" /><span><strong>{mine.checkedIn ? "You're checked in." : mine.status === "approved" ? "You're going." : `${requestStatusText(mine)}.`}</strong>
    {mine.companionOf && ` You're ${mine.partnerName ? `${mine.partnerName}'s` : "a friend's"} +1. Your place goes with theirs.`}</span></p>;
}

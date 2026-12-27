"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Review } from "@/types/domain";
import Avatar from "@/components/live/Avatar";
import { Icon } from "@/components/live/Art";
import { useLive } from "@/components/live/LiveContext";
import Cover from "@/components/ui/Cover";
import { livePost, liveRequest } from "@/lib/api/live";
import { dateLabel } from "@/lib/formatters";
import { feedbackClosed, peopleToRate, RATING_WORDS, ratingTags, type Closed, type RatedPerson } from "@/lib/reviews";

const firstName = (name: string) => name === "Your host" ? "your host" : name.split(" ")[0];
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

/** After a gathering: the guest rates the host, the host rates each guest who came. */
export default function ReviewsView() {
  const { event, eventLoading, isHost, userId, profile, signedIn, state, route, today, busy, run, reload, linkTo, goThroughProfile } = useLive();
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [failed, setFailed] = useState(false);
  // One person at a time, so there is one thing to finish.
  const [open, setOpen] = useState("");
  const closed = event && userId ? feedbackClosed(event, userId, state.requests, today) : null;
  const canLoad = Boolean(event && userId && !closed);

  const load = useCallback(async () => {
    setFailed(false);
    try { setReviews(await liveRequest<Review[]>(`/events/${encodeURIComponent(route.id)}/reviews`)); } catch { setFailed(true); }
  }, [route.id]);
  useEffect(() => { if (canLoad) void load(); }, [canLoad, load]);

  if (!profile) {
    return <section className="mf rv"><h1>Feedback</h1>
      {signedIn ? <div className="disc-empty"><p>We couldn&apos;t load your gatherings.</p><button className="mf-btn" disabled={busy} onClick={() => void run(reload, "")}>Try again</button></div>
        : <div className="disc-empty"><p>Sign in to rate a gathering you went to.</p><button className="mf-btn" onClick={() => goThroughProfile("reviews", route.id)}>Sign in</button></div>}
    </section>;
  }
  if (!event) {
    return <section className="mf rv">{eventLoading ? <p role="status" className="mf-hint">Loading feedback…</p>
      : <div className="disc-empty"><h1>Gathering not found</h1><p>It may have been removed, or the link may be incomplete.</p><a className="mf-btn" {...linkTo("plans")}>My gatherings</a></div>}</section>;
  }

  const people = peopleToRate(event, userId, state.requests, reviews || []);
  const rated = people.filter((p) => p.mine).length;
  const done = !closed && reviews !== null && rated === people.length;

  return <section className="mf rv">
    <a className="ev-round rv-back" {...linkTo(isHost ? "host" : "plans", isHost ? event.id : "")}><Icon name="back" />{isHost ? "Host studio" : "My gatherings"}</a>
    <header className="rv-head">
      <Cover event={event} thumbnail />
      <div>
        <h1>{closed ? "Feedback" : isHost ? "How were your guests?" : "How was it?"}</h1>
        <p><a {...linkTo("event", event.id)}>{event.title}</a>, {dateLabel(event.date)}</p>
      </div>
    </header>

    {closed ? <ClosedReason reason={closed} />
      : failed && !reviews ? <div className="disc-empty"><h2>Feedback didn&apos;t load</h2><p>Nothing you sent is lost.</p><button className="mf-btn" onClick={() => void load()}>Try again</button></div>
      : !reviews ? <p role="status" className="mf-hint">Loading feedback…</p>
      : <>
        <p className="rv-rule">{isHost
          ? "Each guest sees only their own rating, and only after rating you too. It isn't shown on their profile."
          : `${capital(firstName(people[0].name))} sees your rating only after rating you too. It also counts in the average on their profile, without your name.`}</p>
        {isHost && <p className="rv-count" role="status">{done ? "You've rated everyone who came." : `${rated} of ${people.length} rated`}</p>}
        <ul className="rv-people">{people.map((person) => <li key={person.id}>
          <RateCard person={person} about={isHost ? "guest" : "host"} active={open === person.id} onOpen={() => setOpen(person.id)}
            onSend={async (rating, tags) => {
              try {
                const saved = await livePost<Review>(`/events/${encodeURIComponent(event.id)}/reviews`, { to: person.id, rating, tags });
                setReviews((all) => [...(all || []), saved]);
              } catch (error) {
                // Sent before, perhaps from another phone: the reload below shows it.
                if (!/already submitted/i.test((error as Error).message)) return false;
              }
              // Rating them may reveal what they said.
              void load();
              return true;
            }} />
        </li>)}</ul>
        {done && <a className="mf-btn rv-next" {...linkTo(isHost ? "create" : "discover")}>{isHost ? "Host another" : "Find your next gathering"}</a>}
      </>}
  </section>;
}

function ClosedReason({ reason }: { reason: Closed }) {
  const { linkTo, event } = useLive();
  const text: Record<Closed, [string, string]> = {
    "too-early": ["Not yet", "You can leave feedback after the gathering day."],
    "not-in": ["Only for people who were there", "The host and confirmed guests can leave feedback."],
    "not-checked-in": ["You weren't checked in", "Only guests who were checked in at the door can rate the host, so every rating comes from someone who was there."],
    "nobody-came": ["No one to rate", "None of your guests were checked in, so there's nobody to rate for this one."],
    cancelled: ["This one didn't happen", "The gathering was cancelled, so there's nothing to rate."],
  };
  return <div className="disc-empty"><h2>{text[reason][0]}</h2><p>{text[reason][1]}</p>
    <a className="mf-btn mf-btn--quiet" {...linkTo("event", event!.id)}>See the gathering</a></div>;
}

function Stars({ rating }: { rating: number }) {
  return <span className="rv-stars-small" role="img" aria-label={`${rating} of 5 stars`}>{[1, 2, 3, 4, 5].map((n) => <span key={n} data-on={n <= rating || undefined}><Icon name="star" size={18} /></span>)}</span>;
}

type CardProps = { person: RatedPerson; about: "host" | "guest"; active: boolean; onOpen: () => void; onSend: (rating: number, tags: string[]) => Promise<boolean> };

function RateCard({ person, about, active, onOpen, onSend }: CardProps) {
  const { linkTo } = useLive();
  const [rating, setRating] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(false);
  const summary = useRef<HTMLDivElement>(null);
  const justSent = useRef(false);
  const first = firstName(person.name);
  const { mine, theirs } = person;
  // The form is gone once it's sent; keep the reader's place on what replaced it.
  useEffect(() => { if (mine && justSent.current) { justSent.current = false; summary.current?.focus({ preventScroll: true }); } }, [mine]);

  const who = <div className="rv-who">
    <Avatar name={person.name} id={person.id} src={person.avatar} size="lg" />
    <p><a {...linkTo("person", person.id)}>{person.name}</a>{about === "host" && person.name !== "Your host" && <span>Your host</span>}</p>
  </div>;

  if (mine) return <div className="rv-card" ref={summary} tabIndex={-1}>
    {who}
    <dl className="rv-said">
      <div><dt>You said</dt><dd><Stars rating={mine.rating} />{mine.tags.length > 0 && <span>{mine.tags.join(", ")}</span>}</dd></div>
      <div><dt>{capital(first)} said</dt><dd>{theirs ? <><Stars rating={theirs.rating} />{theirs.tags.length > 0 && <span>{theirs.tags.join(", ")}</span>}</>
        : <span>Nothing yet. If {first} rates you, you&apos;ll both see what the other said.</span>}</dd></div>
    </dl>
  </div>;

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rating || sending) return;
    setSending(true);
    setError(false);
    justSent.current = true;
    const sent = await onSend(rating, tags);
    if (!sent) { justSent.current = false; setError(true); }
    setSending(false);
  };

  return <form className="rv-card" onSubmit={send}>
    {who}
    <fieldset className="rv-stars" disabled={sending}>
      <legend className="live-sr-only">Rate {person.name}</legend>
      <div>{[1, 2, 3, 4, 5].map((n) => <label key={n} data-on={n <= rating || undefined}>
        <input type="radio" name={`rating-${person.id}`} value={n} checked={rating === n} aria-label={`${n} of 5, ${RATING_WORDS[n].toLowerCase()}`}
          onClick={onOpen}
          onChange={() => { if ((n >= 4) !== (rating >= 4)) setTags([]); setRating(n); setError(false); onOpen(); }} />
        <Icon name="star" size={40} />
      </label>)}</div>
      <p aria-hidden="true">{rating ? RATING_WORDS[rating] : "Tap a star"}</p>
    </fieldset>
    {rating > 0 && active && <div className="rv-more">
      <fieldset className="mf-group" disabled={sending}>
        <legend className="mf-field">{rating >= 4 ? "What stood out?" : "What could have been better?"} <span>Optional</span></legend>
        <div className="mf-picks">{ratingTags(about, rating).map((tag) => <label key={tag}>
          <input type="checkbox" checked={tags.includes(tag)} onChange={(e) => setTags((all) => e.target.checked ? [...all, tag] : all.filter((t) => t !== tag))} /><span>{tag}</span>
        </label>)}</div>
      </fieldset>
      {rating <= 3 && <p className="mf-hint">If something felt unsafe, <a {...linkTo("person", person.id)}>report it from {first === "your host" ? "their" : `${first}'s`} profile</a>. Reports go to our team, and {first} isn&apos;t told.</p>}
      <div className="rv-send">
        <button className="mf-btn" disabled={sending} aria-busy={sending || undefined}>{sending ? "Sending" : "Send rating"}</button>
        <p className="mf-hint">You can&apos;t change it after sending.</p>
      </div>
      {error && <p className="mf-error" role="alert">Your rating didn&apos;t send. Check your connection and try again.</p>}
    </div>}
  </form>;
}

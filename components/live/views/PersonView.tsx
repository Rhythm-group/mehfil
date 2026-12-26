"use client";

import { useEffect, useState } from "react";
import type { Person } from "@/types/domain";
import { dateLabel, timeLabel, withStop } from "@/lib/formatters";
import { liveRequest, livePost } from "@/lib/api/live";
import Avatar from "@/components/live/Avatar";
import LiveArt from "@/components/live/LiveArt";
import { spotsText, trackRecord } from "@/components/live/HostInfo";
import { EmptyIcon, useLive } from "@/components/live/LiveContext";
import { SocialLinks } from "@/components/live/SocialLinks";

/** Someone's profile: who they are, their track record as a host, and follow, block or report. */
export default function PersonView() {
  const { route, userId, linkTo, go, goThroughProfile, reload, showError, setNotice, busy, setBusy } = useLive();
  const [person, setPerson] = useState<Person | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "missing">("loading");
  const [reporting, setReporting] = useState(false);
  const id = route.id;
  const self = id === userId;

  useEffect(() => {
    let active = true;
    setStatus("loading");
    liveRequest<Person>(`/people/${encodeURIComponent(id)}`)
      .then((found) => { if (active) { setPerson(found); setStatus("ready"); } })
      .catch(() => { if (active) setStatus("missing"); });
    return () => { active = false; };
  }, [id, userId]);

  const act = async (action: () => Promise<unknown>, change: Partial<Person>, message: string) => {
    setBusy(true);
    try {
      await action();
      setPerson((current) => current && { ...current, ...change });
      setNotice(message);
      await reload().catch(() => undefined);
    } catch (error) { showError(error); } finally { setBusy(false); }
  };

  if (status === "loading") return <section className="live-panel" aria-busy="true"><p role="status" className="live-hint">Loading profile…</p></section>;
  if (status === "missing" || !person) {
    return <section className="live-panel"><div className="live-empty"><EmptyIcon /><h1>Profile not found</h1><p>The link may be incomplete, or the account no longer exists.</p><a className="secondary" {...linkTo("discover")}>Browse gatherings</a></div></section>;
  }

  const path = `/people/${encodeURIComponent(person.id)}`;
  const follow = (on: boolean) => {
    if (!userId) { goThroughProfile("person", person.id); return; }
    void act(() => on ? livePost(`${path}/follow`, {}) : liveRequest(`${path}/follow`, { method: "DELETE" }),
      { following: on, followers: person.followers + (on ? 1 : -1) },
      on ? `You're following ${person.name}, and we'll tell you when they host something new.` : withStop(`You've unfollowed ${person.name}`));
  };
  const block = (on: boolean) => void act(
    () => on ? livePost(`${path}/block`, {}) : liveRequest(`${path}/block`, { method: "DELETE" }),
    { blockedByMe: on, following: false },
    on ? `${withStop(`You blocked ${person.name}`)} They can't ask to join your gatherings and you won't see their messages. They aren't told.` : withStop(`You unblocked ${person.name}`));

  return <section className="live-panel live-person">
    <button type="button" className="back" onClick={() => window.history.length > 1 ? window.history.back() : go("discover", "")}>← Back</button>
    <header className="live-person-head">
      <Avatar name={person.name} id={person.id} src={person.avatar} size="xl" />
      <div>
        <h1>{person.name}</h1>
        {person.host && <p className="live-verified"><svg className="live-verified-mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5 14.6 5l3.5-.4.9 3.4 3 1.9-1.4 3.2 1.4 3.2-3 1.9-.9 3.4-3.5-.4L12 23.5 9.4 21l-3.5.4-.9-3.4-3-1.9 1.4-3.2L2 9.7l3-1.9.9-3.4 3.5.4Z" /><path className="live-verified-tick" d="m8 12.5 2.8 2.8L16.5 9.6" /></svg>Host · ID verified with DigiLocker</p>}
        <p className="live-person-stats">
          {person.host && <span>{trackRecord({ name: person.name, verified: true, hosted: person.hosted, rating: person.rating, ratingCount: person.ratingCount })}</span>}
          {person.host && <span>{person.followers} {person.followers === 1 ? "follower" : "followers"}</span>}
          <span>Attended {person.attended} {person.attended === 1 ? "gathering" : "gatherings"}</span>
        </p>
      </div>
    </header>
    {person.bio && <p className="live-person-bio">{person.bio}</p>}
    {person.interests.length > 0 && <ul className="live-person-interests" aria-label="Interests">{person.interests.map((i) => <li key={i}>{i}</li>)}</ul>}
    {person.socials && <SocialLinks socials={person.socials} name={person.name} />}

    {self ? <div className="live-next-step"><p>This is how others see your profile.</p><a className="secondary" {...linkTo("profile")}>Edit profile</a></div>
      : person.blockedByMe ? <div className="live-next-step"><p>{withStop(`You blocked ${person.name}`)} They can&apos;t ask to join your gatherings, and their messages are hidden from you.</p><button type="button" className="secondary" disabled={busy} onClick={() => block(false)}>Unblock</button></div>
      : <div className="live-person-actions">
        {person.host && (person.following
          ? <button type="button" className="secondary" disabled={busy} aria-pressed="true" onClick={() => follow(false)}>Following</button>
          : <button type="button" className="primary" disabled={busy} aria-pressed="false" onClick={() => follow(true)}>Follow</button>)}
        {userId && <details className="live-person-more">
          <summary>More</summary>
          <div>
            <button type="button" className="live-link-button" disabled={busy} onClick={() => block(true)}>Block {person.name}</button>
            <button type="button" className="live-link-button" onClick={() => setReporting(true)}>Report {person.name}</button>
          </div>
        </details>}
      </div>}

    {reporting && <form className="live-report-form" onSubmit={(e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const reason = String(new FormData(form).get("reason") || "");
      void act(() => livePost(`${path}/report`, { reason }), {}, "Report sent. Our team reviews every report privately.").then(() => { setReporting(false); });
    }}>
      <label>What happened? <textarea name="reason" required maxLength={2000} rows={4} /></label>
      <p className="live-hint">Reports are private: {person.name} won&apos;t know. For immediate danger, contact local emergency services.</p>
      <div className="live-confirm-actions"><button className="primary" disabled={busy}>Send report</button><button type="button" className="secondary" onClick={() => setReporting(false)}>Cancel</button></div>
    </form>}

    {person.host && <>
      <h2>Upcoming gatherings</h2>
      {person.upcoming.length ? <div className="live-grid">
        {person.upcoming.map((item) => <a className="live-event-card" key={item.id} {...linkTo("event", item.id)}>
          <LiveArt event={item} thumbnail />
          <span className="eyebrow">{item.category} · {item.city}</span>
          <strong>{item.title}</strong>
          <span className="live-card-meta">{dateLabel(item.date)} · {timeLabel(item.time)} IST · {item.area}</span>
          <span className="live-card-price">{item.priceInr ? `₹${item.priceInr.toLocaleString("en-IN")}` : "Free"}{item.spotsLeft !== undefined && ` · ${spotsText(item)}`}</span>
        </a>)}
      </div> : <p className="live-hint">Nothing coming up right now.{!self && person.host && !person.following && " Follow to hear when there's something new."}</p>}
    </>}
  </section>;
}

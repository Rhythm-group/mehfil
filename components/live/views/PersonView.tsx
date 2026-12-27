"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Person } from "@/types/domain";
import { withStop } from "@/lib/formatters";
import { liveRequest, livePost } from "@/lib/api/live";
import { hostingFacts } from "@/lib/people";
import { Icon } from "@/components/live/Art";
import Avatar from "@/components/live/Avatar";
import ConfirmAction from "@/components/live/ConfirmAction";
import { VerifiedMark } from "@/components/live/HostInfo";
import { useLive } from "@/components/live/LiveContext";
import { SocialLinks } from "@/components/live/SocialLinks";
import GatheringCard from "@/components/ui/GatheringCard";

/** Someone's profile: who they are, their track record as a host, and follow, block or report. */
export default function PersonView() {
  const { route, userId, linkTo, go, goThroughProfile, reload, showError, setNotice, busy, setBusy } = useLive();
  const [person, setPerson] = useState<Person | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "missing" | "failed">("loading");
  const [more, setMore] = useState(false);
  const [reporting, setReporting] = useState(false);
  const id = route.id;
  const self = id === userId;
  const latest = useRef(0);

  const load = useCallback(async () => {
    const turn = ++latest.current;
    setStatus("loading");
    try {
      const found = await liveRequest<Person>(`/people/${encodeURIComponent(id)}`);
      if (turn === latest.current) { setPerson(found); setStatus("ready"); }
    } catch (error) {
      // Only the server can say someone doesn't exist; anything else may work next time.
      if (turn === latest.current) setStatus(/not found/i.test((error as Error).message) ? "missing" : "failed");
    }
  }, [id]);
  useEffect(() => { void load(); return () => { latest.current++; }; }, [load, userId]);

  if (status === "loading") return <section className="mf pp-state" aria-busy="true"><p role="status" className="mf-hint">Loading profile…</p></section>;
  if (status === "failed") return <section className="mf pp-state disc-empty"><h1>This profile didn&apos;t load</h1><p>Check your connection and try again.</p><button className="mf-btn" onClick={() => void load()}>Try again</button></section>;
  if (status === "missing" || !person) return <section className="mf pp-state disc-empty"><h1>Profile not found</h1><p>The link may be incomplete, or the account no longer exists.</p><a className="mf-btn" {...linkTo("discover")}>Browse gatherings</a></section>;

  const path = `/people/${encodeURIComponent(person.id)}`;
  const act = async (action: () => Promise<unknown>, change: Partial<Person>, message: string) => {
    setBusy(true);
    try {
      await action();
      setPerson((current) => current && { ...current, ...change });
      setNotice(message);
      await reload().catch(() => undefined);
      return true;
    } catch (error) { showError(error); return false; } finally { setBusy(false); }
  };
  const follow = (on: boolean) => {
    if (!userId) { goThroughProfile("person", person.id); return; }
    void act(() => on ? livePost(`${path}/follow`, {}) : liveRequest(`${path}/follow`, { method: "DELETE" }),
      { following: on, followers: person.followers + (on ? 1 : -1) },
      on ? `You're following ${person.name}, and we'll tell you when they host something new.` : withStop(`You've unfollowed ${person.name}`));
  };
  const block = async (on: boolean) => {
    const done = await act(
      () => on ? livePost(`${path}/block`, {}) : liveRequest(`${path}/block`, { method: "DELETE" }),
      { blockedByMe: on, following: false, followers: person.followers - (on && person.following ? 1 : 0) },
      on ? `${withStop(`You blocked ${person.name}`)} They can't ask to join your gatherings and you won't see their messages. They aren't told.` : withStop(`You unblocked ${person.name}`));
    // The button that was pressed is gone.
    if (done) { setMore(false); document.getElementById("main-content")?.focus({ preventScroll: true }); }
    return done;
  };

  const first = person.name.split(" ")[0];
  const letters = Math.max(6, ...person.name.split(/\s+/).map((word) => word.length));
  const { headline, details } = hostingFacts(person);
  const empty = !person.bio && !person.interests.length;

  return <article className="mf pp">
    <button type="button" className="ev-round pp-back" onClick={() => window.history.length > 1 ? window.history.back() : go("discover", "")}><Icon name="back" />Back</button>

    <header className="pp-head" style={{ "--letters": letters } as React.CSSProperties}>
      <Avatar name={person.name} id={person.id} src={person.avatar} size="xl" />
      <div className="pp-who">
        <h1>{person.name}</h1>
        {person.host && <p><VerifiedMark />Host · ID verified with DigiLocker</p>}
      </div>
      {self ? <div className="pp-note"><p>This is how others see your profile.</p><a className="mf-btn mf-btn--quiet mf-btn--small" {...linkTo("profile")}>Edit profile</a></div>
        : person.blockedByMe ? <div className="pp-note"><p>{withStop(`You blocked ${person.name}`)} They can&apos;t ask to join your gatherings, and their messages are hidden from you.</p><button type="button" className="mf-btn mf-btn--quiet mf-btn--small" disabled={busy} onClick={() => void block(false)}>Unblock</button></div>
        : <div className="pp-actions">
          {person.host && <button type="button" className={`mf-btn${person.following ? " mf-btn--quiet" : ""}`} disabled={busy} aria-pressed={Boolean(person.following)} onClick={() => follow(!person.following)}>{person.following ? <><Icon name="check" />Following</> : "Follow"}</button>}
          {userId && <button type="button" className="mf-btn mf-btn--quiet" aria-expanded={more} aria-controls="person-more" onClick={() => { setMore(!more); setReporting(false); }}>More</button>}
        </div>}
      {more && !self && !person.blockedByMe && <div className="pp-more" id="person-more">
        {reporting ? <ReportForm name={person.name} onCancel={() => setReporting(false)} onSend={async (reason) => {
          try { await livePost(`${path}/report`, { reason }); } catch { return false; }
          setReporting(false); setMore(false);
          setNotice("Report sent. Our team reviews every report privately.");
          document.getElementById("main-content")?.focus();
          return true;
        }} /> : <>
          <button type="button" className="mf-btn mf-btn--quiet mf-btn--small" onClick={() => setReporting(true)}>Report {person.name}</button>
          <ConfirmAction label={`Block ${person.name}`} question={`Block ${person.name}?`} yes={`Block ${first}`} no="Don't block" onConfirm={() => block(true)}>
            They can&apos;t ask to join your gatherings, and you won&apos;t see their messages.{person.host && " If you follow each other, that ends."} They aren&apos;t told, and you can undo it here.
          </ConfirmAction>
        </>}
      </div>}
    </header>

    <div className="pp-main">
      <section className="pp-facts" data-host={person.host || undefined} aria-label="On Mehfil">
        <p>{headline}</p>
        <ul>{details.map((fact) => <li key={fact}>{fact}</li>)}</ul>
        {self && person.host && person.rating === undefined && <p className="mf-hint">Your average rating shows here once you have 3 ratings.</p>}
      </section>
      {person.bio && <p className="pp-bio">{person.bio}</p>}
      {self && empty && <p className="mf-hint">You haven&apos;t written anything about yourself yet. A line or two helps hosts and guests know who&apos;s coming.</p>}
      {person.interests.length > 0 && <section><h2>Into</h2><ul className="pp-interests" aria-label="Interests">{person.interests.map((i) => <li key={i}>{i}</li>)}</ul></section>}
      {Object.values(person.socials || {}).some(Boolean) && <section><h2>Elsewhere</h2><SocialLinks socials={person.socials} name={person.name} /></section>}
      {person.host && <section>
        <h2>Coming up</h2>
        {person.upcoming.length ? <div className="mf-grid">{person.upcoming.map(({ hostInfo: _host, ...item }) => <GatheringCard key={item.id} event={item} {...linkTo("event", item.id)} />)}</div>
          : <p className="mf-hint">Nothing coming up right now.{!self && !person.following && !person.blockedByMe && ` Follow ${first} to hear when there's something new.`}</p>}
      </section>}
    </div>
  </article>;
}

function ReportForm({ name, onSend, onCancel }: { name: string; onSend: (reason: string) => Promise<boolean>; onCancel: () => void }) {
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  return <form className="pp-report" noValidate onSubmit={async (e) => {
    e.preventDefault();
    if (!reason.trim()) { setError("Tell us what happened first."); document.getElementById("report-reason")?.focus(); return; }
    setSending(true);
    setError("");
    if (!await onSend(reason.trim())) { setError("Your report didn't send. What you wrote is still here, so try again in a moment."); setSending(false); }
  }}>
    <div className="mf-group">
      <label className="mf-field" htmlFor="report-reason">What happened?</label>
      <p className="mf-hint" id="report-hint">Only our team reads this. {withStop(`We don't tell ${name}`)} If someone is in danger now, call 112.</p>
      <textarea id="report-reason" className="mf-input" rows={5} maxLength={2000} autoFocus value={reason} onChange={(e) => { setReason(e.target.value); setError(""); }}
        aria-invalid={error ? true : undefined} aria-describedby={`report-hint${error ? " report-error" : ""}`} />
      {error && <p className="mf-error" id="report-error" role="alert">{error}</p>}
    </div>
    <div className="ca-buttons">
      <button className="mf-btn mf-btn--small mf-btn--strong" disabled={sending} aria-busy={sending || undefined}>{sending ? "Sending" : "Send report"}</button>
      <button type="button" className="mf-btn mf-btn--quiet mf-btn--small" disabled={sending} onClick={onCancel}>Cancel</button>
    </div>
  </form>;
}

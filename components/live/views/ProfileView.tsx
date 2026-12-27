"use client";

import { useEffect, useState } from "react";
import type { Profile } from "@/types/auth";
import AccountData from "@/components/live/AccountData";
import NotificationSettings from "@/components/live/NotificationSettings";
import ProfileForm from "@/components/live/ProfileForm";
import ProfilePhoto from "@/components/live/ProfilePhoto";
import ProfileSetup from "@/components/live/ProfileSetup";
import SignIn from "@/components/live/SignIn";
import { leaveWith } from "@/components/live/goodbye";
import { useLive } from "@/components/live/LiveContext";
import { liveAuth, liveRequest } from "@/lib/api/live";
import { withStop } from "@/lib/formatters";
import { profileIsComplete } from "@/lib/live-flow";
import { disablePush } from "@/lib/push-client";

/** Signing in, the first three questions, and then someone's own profile and settings: whichever they need. */
export default function ProfileView() {
  const { profile, returnTo, setReturnTo, go, run, busy, setNotice, clearPrivateData, state, linkTo } = useLive();
  // Which first-time screen to keep up while the account loads, so the full profile never flashes past.
  const [entering, setEntering] = useState<"signin" | "setup" | null>(null);
  // The form starts again from what was just stored, or from the start on "Undo".
  const [form, setForm] = useState<{ round: number; saved?: Profile }>({ round: 0 });
  const complete = profileIsComplete(profile);

  /** On to where they were headed, or to what's on. */
  const carryOn = (message: string) => {
    if (returnTo) go(returnTo.view, returnTo.id, "", true); else go("discover", "", "", true);
    setReturnTo(null);
    setNotice(message);
  };
  // Already signed in and only passing through (/signin?next=…): nothing to ask, so carry on.
  const passing = complete && Boolean(returnTo) && !entering;
  useEffect(() => { if (passing) { go(returnTo!.view, returnTo!.id, "", true); setReturnTo(null); } }, [passing]); // eslint-disable-line react-hooks/exhaustive-deps

  const signOut = () => run(async () => {
    // This phone's notifications belong to this account; stop them before signing out.
    await disablePush();
    const { error } = await liveAuth().auth.signOut();
    if (error) throw error;
    clearPrivateData();
    setReturnTo(null);
    leaveWith("Signed out.");
  }, "Signed out.");

  if (!profile || entering === "signin") return <SignIn onEntering={(on) => setEntering(on ? "signin" : null)} onIn={() => {
    // From "Email settings" in an email, the settings are where they were headed.
    if (complete && window.location.hash !== "#notifications") carryOn(`Welcome back, ${profile!.name.split(" ")[0]}.`); else setEntering(null);
  }} />;
  if (!complete || entering === "setup") return <ProfileSetup profile={profile} onEntering={(on) => setEntering(on ? "setup" : null)}
    onDone={(name) => carryOn(returnTo ? `You're set, ${name}.` : `You're set, ${name}. Here's what's on.`)} onSignOut={() => void signOut()} />;
  if (passing) return null;

  return <div className="mf pf">
    <header className="pf-head">
      <ProfilePhoto profile={profile} />
      <a className="mf-btn mf-btn--quiet mf-btn--small" {...linkTo("person", profile.id)}>View public profile</a>
    </header>
    <div className="pf-main">
      <ProfileForm key={form.round} profile={form.saved || profile} onSaved={(saved) => setForm((f) => ({ round: f.round + 1, saved }))} onUndo={() => setForm((f) => ({ ...f, round: f.round + 1 }))} />
      <div className="pf-more">
        <NotificationSettings key={`${profile.email}:${profile.emailVerified}`} />
        {state.blocked.length > 0 && <details>
          <summary><h2>People you&apos;ve blocked</h2><span>{state.blocked.length}</span></summary>
          <div>
            <p className="mf-hint">They can&apos;t ask to join your gatherings, and you don&apos;t see their messages. They aren&apos;t told.</p>
            <ul className="pf-rows">{state.blocked.map((person) => <li key={person.id}>
              <strong>{person.name}</strong>
              <button type="button" className="mf-btn mf-btn--quiet mf-btn--small" aria-label={`Unblock ${person.name}`} disabled={busy} onClick={() => run(() => liveRequest(`/people/${encodeURIComponent(person.id)}/block`, { method: "DELETE" }), withStop(`You unblocked ${person.name}`))}>Unblock</button>
            </li>)}</ul>
          </div>
        </details>}
        <AccountData />
        <button type="button" className="pf-signout" disabled={busy} onClick={() => void signOut()}>Sign out</button>
      </div>
    </div>
  </div>;
}

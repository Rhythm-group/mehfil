"use client";

import { useEffect, useRef, useState } from "react";
import type { Profile } from "@/types/auth";
import { liveRequest } from "@/lib/api/live";
import { LIVE_CATEGORIES } from "@/lib/live-categories";
import { phoneLabel } from "@/lib/formatters";
import { emailProblem, readDateOfBirth } from "@/lib/sign-in";
import DateOfBirth from "./DateOfBirth";
import { Icon } from "./Art";
import { useLive } from "./LiveContext";
import { readSocialFields, SocialFields, type SocialErrors } from "./SocialLinks";

const MOST_INTERESTS = 5;
const BIO = 160;
const contents = (form: HTMLFormElement) => JSON.stringify([...new FormData(form)]);

type Props = { profile: Profile; /** Saved: show the form again with what is stored now. */ onSaved: (profile: Profile) => void; onUndo: () => void };

/** Everything someone can say about themselves, split by who gets to see it. The save bar appears once something changes. */
export default function ProfileForm({ profile, onSaved, onUndo }: Props) {
  const { today, reload, setNotice } = useLive();
  const form = useRef<HTMLFormElement>(null);
  const stored = useRef("");
  const [changed, setChanged] = useState(false);
  const [working, setWorking] = useState(false);
  const [bio, setBio] = useState(profile.bio || "");
  const [interests, setInterests] = useState<string[]>(profile.interests || []);
  const [errors, setErrors] = useState<{ name?: string; email?: string; dob?: string; form?: string }>({});
  const [socialErrors, setSocialErrors] = useState<SocialErrors>({});

  useEffect(() => { stored.current = contents(form.current!); }, []);
  // Runs after React has put a ticked interest into the form.
  const check = () => window.setTimeout(() => { if (form.current) setChanged(contents(form.current) !== stored.current); }, 0);
  useEffect(() => {
    if (!changed) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed]);

  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (working || !changed) return;
    const data = new FormData(e.currentTarget);
    const name = String(data.get("name") || "").trim();
    const email = String(data.get("email") || "").trim();
    const birth = readDateOfBirth(data, today);
    const { socials, errors: badSocials } = readSocialFields(data);
    const found = {
      ...(!name && { name: "Add your name." }),
      ...(emailProblem(email) && { email: emailProblem(email) }),
      ...("error" in birth && { dob: birth.error }),
    };
    setErrors(found);
    setSocialErrors(badSocials);
    const social = Object.keys(badSocials)[0];
    const first = found.name ? "profile-name" : social ? `social-${social}` : found.email ? "profile-email" : found.dob ? "profile-dob" : "";
    if (first || "error" in birth) { document.getElementById(first)?.focus(); return; }
    setWorking(true);
    try {
      const saved = await liveRequest<Profile>("/users/me", { method: "PATCH", body: JSON.stringify({ name, email, dob: birth.dob, bio: bio.trim(), interests, socials }) });
      const newEmail = email.toLowerCase() !== profile.email.toLowerCase();
      onSaved(saved);
      setNotice(newEmail && profile.emailDelivery ? `Saved. Confirm your new email with the link we're sending to ${email}.` : "Profile saved.");
      void reload().catch(() => undefined);
    } catch (problem) {
      setErrors({ form: problem instanceof TypeError ? "We couldn't connect. Check your internet and try again." : (problem as Error)?.message || "That didn't save. Try again." });
      setWorking(false);
    }
  };

  const describe = (key: "name" | "email") => ({ "aria-invalid": Boolean(errors[key]) || undefined, "aria-describedby": `profile-${key}-hint${errors[key] ? ` profile-${key}-error` : ""}` });

  return <form ref={form} className="pf-form" noValidate onSubmit={save} onInput={check} onChange={check}>
    <section aria-labelledby="public-heading">
      <h2 id="public-heading">What people see</h2>
      <div className="mf-group">
        <label className="mf-field" htmlFor="profile-name">Name</label>
        <input id="profile-name" name="name" className="mf-input" autoComplete="name" maxLength={80} defaultValue={profile.name} {...describe("name")} />
        <p className="mf-hint" id="profile-name-hint">Hosts and the people you&apos;re going with see it. Everyone else sees your first name and last initial.</p>
        {errors.name && <p className="mf-error" id="profile-name-error">{errors.name}</p>}
      </div>
      <div className="mf-group">
        <label className="mf-field" htmlFor="profile-bio">About me</label>
        <textarea id="profile-bio" name="bio" className="mf-input" rows={3} maxLength={BIO} value={bio} aria-describedby="profile-bio-hint" placeholder="Weekend cyclist, always up for board games." onChange={(e) => setBio(e.target.value)} />
        <p className="mf-hint" id="profile-bio-hint">Hosts read this when you ask to join. {BIO - bio.length} characters left.</p>
      </div>
      <fieldset className="mf-group">
        <legend className="mf-field">Interests</legend>
        <p className="mf-hint">{interests.length >= MOST_INTERESTS ? "That's all five. Take one off to swap it." : `Pick up to five.${interests.length ? ` ${interests.length} picked.` : ""}`}</p>
        <div className="mf-picks">{LIVE_CATEGORIES.map((name) => <label key={name}>
          <input type="checkbox" name="interests" value={name} checked={interests.includes(name)} disabled={!interests.includes(name) && interests.length >= MOST_INTERESTS}
            onChange={(e) => setInterests((current) => e.target.checked ? [...current, name] : current.filter((i) => i !== name))} />
          <span>{name}</span>
        </label>)}</div>
      </fieldset>
      <SocialFields socials={profile.socials} errors={socialErrors} />
    </section>

    <section aria-labelledby="private-heading">
      <h2 id="private-heading">Only you see</h2>
      <div className="mf-group">
        <label className="mf-field" htmlFor="profile-email">Email</label>
        <input id="profile-email" name="email" type="email" className="mf-input" autoComplete="email" maxLength={160} defaultValue={profile.email} {...describe("email")} />
        <p className="mf-hint" id="profile-email-hint">{profile.emailDelivery ? "For host replies and reminders before you go. " : ""}Hosts and guests never see it.</p>
        {errors.email && <p className="mf-error" id="profile-email-error">{errors.email}</p>}
      </div>
      <DateOfBirth id="profile-dob" value={profile.dob} error={errors.dob} />
      <div className="mf-group">
        <p className="mf-field">Mobile number</p>
        <p className="pf-locked"><Icon name="lock" />{phoneLabel(profile.phone)}</p>
        <p className="mf-hint">This is how you sign in, so it can&apos;t be changed here.</p>
      </div>
    </section>

    {changed && <div className="pf-save" role="group" aria-label="Unsaved changes">
      {errors.form ? <p className="mf-error" role="alert">{errors.form}</p> : <p>Not saved</p>}
      <button type="button" className="mf-btn mf-btn--quiet" disabled={working} onClick={onUndo}>Undo</button>
      <button className="mf-btn" disabled={working} aria-busy={working || undefined}>{working ? "Saving" : "Save"}</button>
    </div>}
  </form>;
}

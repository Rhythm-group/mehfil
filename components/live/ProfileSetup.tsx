"use client";

import { useEffect, useRef, useState } from "react";
import type { Profile } from "@/types/auth";
import { liveRequest } from "@/lib/api/live";
import { emailProblem, readDateOfBirth } from "@/lib/sign-in";
import { phoneLabel } from "@/lib/formatters";
import DateOfBirth from "./DateOfBirth";
import { useLive } from "./LiveContext";

type Errors = { name?: string; email?: string; dob?: string; form?: string };

type Props = { profile: Profile; onEntering: (entering: boolean) => void; onDone: (name: string) => void; onSignOut: () => void };

/** The three things a new account needs before joining or hosting. Everything else can wait for the profile. */
export default function ProfileSetup({ profile, onEntering, onDone, onSignOut }: Props) {
  const { reload, today, busy } = useLive();
  const [errors, setErrors] = useState<Errors>({});
  const [working, setWorking] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); window.scrollTo(0, 0); }, []);

  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (working) return;
    const form = new FormData(e.currentTarget);
    const text = (key: string) => String(form.get(key) || "").trim();
    const name = text("name");
    const email = text("email");
    const birth = readDateOfBirth(form, today);
    const found: Errors = {
      ...(!name && { name: "Add your name." }),
      ...(emailProblem(email) && { email: emailProblem(email) }),
      ...("error" in birth && { dob: birth.error }),
    };
    setErrors(found);
    const first = found.name ? "setup-name" : found.email ? "setup-email" : found.dob ? "setup-dob" : "";
    if (first || "error" in birth) { document.getElementById(first)?.focus(); return; }
    setWorking(true);
    onEntering(true);
    try {
      await liveRequest<Profile>("/users/me", { method: "PATCH", body: JSON.stringify({ name, email, dob: birth.dob }) });
      await reload();
      onDone(name.split(/\s+/)[0]);
    } catch (problem) {
      onEntering(false);
      setErrors({ form: problem instanceof TypeError ? "We couldn't connect. Check your internet and try again." : (problem as Error)?.message || "That didn't save. Try again." });
      setWorking(false);
    }
  };

  const bad = (key: keyof Errors) => ({ "aria-invalid": Boolean(errors[key]) || undefined, "aria-describedby": `setup-${key}-hint${errors[key] ? ` setup-${key}-error` : ""}` });
  const problem = (key: keyof Errors) => errors[key] && <p className="mf-error" id={`setup-${key}-error`}>{errors[key]}</p>;

  return <section className="mf si" data-plain>
    <div className="si-form">
      <div>
        <h1 ref={heading} tabIndex={-1}>Nice to meet you</h1>
        <p>Three quick things and you&apos;re set.</p>
      </div>
      <form noValidate onSubmit={save}>
        <div className="mf-group">
          <label className="mf-field" htmlFor="setup-name">Name</label>
          <input id="setup-name" name="name" className="mf-input" autoComplete="name" maxLength={80} defaultValue={profile.name === "New member" ? "" : profile.name} {...bad("name")} />
          <p className="mf-hint" id="setup-name-hint">Hosts and the people you&apos;re going with see it. Everyone else sees your first name and last initial.</p>
          {problem("name")}
        </div>
        <div className="mf-group">
          <label className="mf-field" htmlFor="setup-email">Email</label>
          <input id="setup-email" name="email" type="email" className="mf-input" autoComplete="email" maxLength={160} defaultValue={profile.email} {...bad("email")} />
          <p className="mf-hint" id="setup-email-hint">{profile.emailDelivery ? "For host replies and reminders before you go. " : ""}Hosts and guests never see it.</p>
          {problem("email")}
        </div>
        <DateOfBirth id="setup-dob" value={profile.dob} error={errors.dob} />
        {errors.form && <p className="mf-error" role="alert">{errors.form}</p>}
        <button className="mf-btn" disabled={working} aria-busy={working || undefined}>{working ? "Saving" : "Save and continue"}</button>
      </form>
      <p className="si-small">Signed in as <span className="si-number">{phoneLabel(profile.phone)}</span>. <button type="button" className="live-link-button" disabled={busy || working} onClick={onSignOut}>Not you? Sign out</button></p>
    </div>
  </section>;
}

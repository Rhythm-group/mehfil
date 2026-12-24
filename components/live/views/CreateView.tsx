"use client";

import { useEffect, useRef, useState } from "react";
import type { Event } from "@/types/domain";
import { dateLabel, timeLabel } from "@/lib/formatters";
import { useLive } from "@/components/live/LiveContext";
import { livePost, liveRequest } from "@/lib/api/live";
import { LIVE_CATEGORIES } from "@/lib/live-categories";

type CityOption = { name: string; state: string; value: string };
const STEPS = ["Meetup", "When and where", "Guests and publish"];

export default function CreateView() {
  const { profile, userId, busy, run, go, setNotice, today } = useLive();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Record<string, FormDataEntryValue>>({});
  const [cityOptions, setCityOptions] = useState<CityOption[]>([]);
  const formRef = useRef<HTMLFormElement>(null);
  const cityLookup = useRef(0);
  const previousStep = useRef(step);

  // When the step changes the button that had focus is hidden; move focus to the new step's first field.
  useEffect(() => {
    if (previousStep.current === step) return;
    previousStep.current = step;
    // The effect runs after the new step is visible, so focus can move immediately.
    formRef.current?.querySelector<HTMLElement>(`[data-create-step="${step}"] :is(input, select, textarea)`)?.focus();
  }, [step]);

  const suggestCities = (value: string) => {
    const version = ++cityLookup.current;
    if (value.trim().length < 2) { setCityOptions([]); return; }
    liveRequest<CityOption[]>(`/cities?${new URLSearchParams({ q: value })}`)
      .then((items) => { if (version === cityLookup.current) setCityOptions(items); })
      .catch(() => { /* Suggestions are optional; the step check still validates the city. */ });
  };

  const advance = async () => {
    const form = formRef.current;
    if (!form) return;
    const fields = form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(`[data-create-step="${step}"] :is(input, textarea, select)`);
    const cityInput = form.elements.namedItem("city") as HTMLInputElement | null;
    cityInput?.setCustomValidity("");
    for (const field of fields) if (!field.reportValidity()) return;
    if (step === 1 && cityInput) {
      try {
        const [match] = await liveRequest<CityOption[]>(`/cities?${new URLSearchParams({ q: cityInput.value, exact: "1" })}`);
        if (!match) {
          cityInput.setCustomValidity("Choose a city from the suggestions, for example Bengaluru or Pune.");
          cityInput.reportValidity();
          return;
        }
        cityInput.value = match.value;
      } catch {
        // If the lookup is unavailable, the server still validates the city on publish.
      }
    }
    const data = Object.fromEntries(new FormData(form));
    if (step === 1 && String(data.end) <= String(data.time)) {
      const endInput = form.elements.namedItem("end") as HTMLInputElement | null;
      endInput?.setCustomValidity("End time must be after the start time.");
      endInput?.reportValidity();
      return;
    }
    setNotice("");
    setDraft(data);
    setStep((current) => Math.min(current + 1, STEPS.length - 1));
  };

  const publish = (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (step !== STEPS.length - 1) { void advance(); return; }
    const form = Object.fromEntries(new FormData(e.currentTarget));
    const payload = { ...form, capacity: Number(form.capacity), priceInr: 0, host: userId,
      id: "server-generated", color: "orange", symbol: form.category === "Music" ? "record" : form.category === "Outdoors" ? "sun" : "dice",
      adultsOnly: false, joinMode: form.joinMode === "open" ? "open" : "approval" };
    let created: Event | null = null;
    run(async () => { created = await livePost<Event>("/events", payload); }, "Gathering published.")
      .then((saved) => { if (saved && created) go("event", (created as Event).id, "", true); });
  };

  return <section className="live-panel"><button className="back" onClick={() => go("host")}>← Host studio</button><h1>Create a free gathering</h1>
    {!profile?.hostVerified ? <div className="live-next-step"><p>To publish a meetup, complete your profile and apply to host. We review applications before publication.</p><button className="primary" onClick={() => go("host", "")}>Continue to host application</button></div> : <>
      <ol className="live-create-progress" aria-label="Meetup creation steps">{STEPS.map((name, index) => <li key={name} aria-current={step === index ? "step" : undefined}>{index + 1}. {name}</li>)}</ol>
      <form ref={formRef} onSubmit={publish}>
        <fieldset className="live-create-step" data-create-step="0" hidden={step !== 0}><legend>Meetup details</legend>
          <label>Title <input name="title" required maxLength={90} /></label>
          <label>Category <select name="category">{LIVE_CATEGORIES.map((name) => <option key={name}>{name}</option>)}</select></label>
          <label>Description <textarea name="description" required maxLength={1200} /></label>
        </fieldset>
        <fieldset className="live-create-step" data-create-step="1" hidden={step !== 1}><legend>When and where</legend>
          <label>City <input name="city" required maxLength={80} placeholder="Start typing, e.g. Bengaluru" list="live-city-options" autoComplete="off" onChange={(e) => { e.currentTarget.setCustomValidity(""); suggestCities(e.currentTarget.value); }} /></label>
          <datalist id="live-city-options">{cityOptions.map((city) => <option key={`${city.name}-${city.state}-${city.value}`} value={city.value}>{city.name}, {city.state}</option>)}</datalist>
          <label>Neighbourhood <input name="area" required maxLength={60} /></label>
          <label>Date <input name="date" type="date" min={today} required /></label>
          <label>Start time <input name="time" type="time" required /></label>
          <label>End time <input name="end" type="time" required onChange={(e) => e.currentTarget.setCustomValidity("")} /></label>
          <label>Exact address <textarea name="address" required maxLength={200} /></label>
          <p>The address is shared only with approved guests on the gathering day.</p>
        </fieldset>
        <fieldset className="live-create-step" data-create-step="2" hidden={step !== 2}><legend>Guests and publish</legend>
          <label>Total group size, including you <input name="capacity" type="number" min={2} max={20} defaultValue={8} required /></label>
          <label>Joining <select name="joinMode"><option value="approval">I approve each guest</option><option value="open">Anyone can join until it's full</option></select></label>
          <label>House rules <textarea name="rules" required maxLength={1000} placeholder="e.g. Arrive on time, be kind to first-timers." /></label>
          {step === 2 && <div className="live-next-step live-create-summary"><strong>Before you publish</strong>
            <p><strong>{String(draft.title || "Untitled")}</strong> · {String(draft.category || "Games")}</p>
            <p>{draft.date ? dateLabel(String(draft.date)) : "No date"}{draft.time ? ` · ${timeLabel(String(draft.time))}` : ""}{draft.end ? `–${timeLabel(String(draft.end))}` : ""} IST</p>
            <p>{String(draft.area || "")}, {String(draft.city || "")}</p>
            <p>{String(draft.description || "")}</p>
            <p>Address (shown to approved guests on the day): {String(draft.address || "")}</p>
            <p>Free meetup.</p></div>}
        </fieldset>
        <div className="live-create-actions">
          {step > 0 && <button type="button" className="secondary" onClick={() => setStep((current) => current - 1)}>Previous step</button>}
          {step < STEPS.length - 1 ? <button type="button" className="primary" onClick={() => void advance()}>Continue</button> : <button type="submit" className="primary" disabled={busy}>Publish gathering</button>}
        </div>
      </form></>}
  </section>;
}

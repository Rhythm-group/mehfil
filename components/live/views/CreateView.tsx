"use client";

import { openPicker } from "@/components/live/openPicker";
import LocationPicker from "@/components/live/LocationPicker";
import { useEffect, useRef, useState } from "react";
import type { Event } from "@/types/domain";
import { dateLabel, timeLabel } from "@/lib/formatters";
import { useLive } from "@/components/live/LiveContext";
import { livePost, liveRequest } from "@/lib/api/live";
import { GatewaySettings } from "@/components/live/Payments";
import { LIVE_CATEGORIES } from "@/lib/live-categories";
import {
  SECTIONS, emptyListing, listingForEdit, listingFromDraft, listingFromEvent, majorChanges, priceText, toEventPayload, validateSection,
  type FieldErrors, type ListingForm,
} from "@/components/live/listing";

type CityOption = { name: string; state: string; value: string };
type Draft = { id: string; data: Partial<ListingForm>; updatedAt: string };
const MAX_QUESTIONS = 3;
const MAX_UPLOAD = 2 * 1024 * 1024;

const MAX_THUMB = 400 * 1024;

async function resizeTo(bitmap: ImageBitmap, width: number, maxBytes: number) {
  const scale = Math.min(1, width / bitmap.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.85, 0.72, 0.6]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (blob && blob.size <= maxBytes) return blob;
  }
  throw new Error("This image is too large. Try a smaller one.");
}

/**
 * Shrink large photos in the browser so uploads stay under 2 MB, and make an 800 px copy
 * for listing cards, which download a fraction of the full cover.
 */
async function prepareCover(file: File): Promise<{ cover: Blob; thumb: Blob }> {
  const bitmap = await createImageBitmap(file);
  return { cover: await resizeTo(bitmap, 1600, MAX_UPLOAD), thumb: await resizeTo(bitmap, 800, MAX_THUMB) };
}

function ErrorIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5h.01" /></svg>;
}

function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return <div className="live-field">
    <label htmlFor={id}>{label}</label>
    {hint && <span className="live-hint" id={`${id}-hint`}>{hint}</span>}
    {children}
    {error && <p className="live-field-error" id={`${id}-error`}><ErrorIcon />{error}</p>}
  </div>;
}

/** Props that connect an input to its hint and error text. */
const describe = (id: string, hint: boolean, error?: string) => ({
  id, "aria-invalid": error ? true : undefined,
  "aria-describedby": [hint ? `${id}-hint` : "", error ? `${id}-error` : ""].filter(Boolean).join(" ") || undefined,
});

export default function CreateView() {
  const { profile, userId, busy, run, go, setNotice, showError, today, route, state } = useLive();
  const [form, setForm] = useState<ListingForm>(emptyListing);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(0);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [cityOptions, setCityOptions] = useState<CityOption[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [loading, setLoading] = useState(Boolean(route.id));
  const headingRef = useRef<HTMLHeadingElement>(null);
  const cityLookup = useRef(0);
  const previousStep = useRef(step);
  const section = SECTIONS[step];
  const last = SECTIONS.length - 1;
  // Editing a published gathering (?draft=edit:<eventId>).
  const editId = route.id.startsWith("edit:") ? route.id.slice(5) : "";
  const editing = editId ? state.events.find((e) => e.id === editId && e.host === userId) : undefined;
  const [original, setOriginal] = useState<ListingForm | null>(null);
  // The host's UPI ID: a priced gathering needs one so guests can pay. null until loaded.
  const [gatewayConnected, setGatewayConnected] = useState<boolean | null>(null);
  const editRequests = state.requests.filter((r) => r.eventId === editId && ["pending", "approved", "waitlisted"].includes(r.status));
  const locked = editRequests.length > 0;
  const seatsTaken = editRequests.filter((r) => r.status === "approved").reduce((sum, r) => sum + (r.seats ?? 1), 0);

  // Open a saved draft (?draft=<id>) or copy a past gathering (?draft=copy:<eventId>).
  useEffect(() => {
    const id = route.id;
    if (!id || !profile?.hostVerified) { setLoading(false); return; }
    if (id.startsWith("edit:")) {
      if (editing) { const current = listingForEdit(editing); setForm(current); setOriginal(current); setReached(last); }
      else showError("That gathering can't be edited. It may have started or been cancelled.");
      setLoading(false);
      return;
    }
    if (id.startsWith("copy:")) {
      const source = state.events.find((e) => e.id === id.slice(5));
      if (source) { setForm(listingFromEvent(source)); setReached(last); }
      setLoading(false);
      return;
    }
    liveRequest<Draft[]>("/host/drafts")
      .then((drafts) => {
        const draft = drafts.find((d) => d.id === id);
        if (!draft) { showError("That draft could not be found. It may have been published or deleted."); return; }
        setForm(listingFromDraft(draft.data));
        setDraftId(draft.id);
        setReached(last);
      })
      .catch(showError)
      .finally(() => setLoading(false));
  }, [route.id, profile?.hostVerified]);

  // Moving between sections hides the button that had focus; put focus on the new section's heading.
  useEffect(() => {
    if (previousStep.current === step) return;
    previousStep.current = step;
    headingRef.current?.focus();
  }, [step]);

  const set = <K extends keyof ListingForm>(key: K, value: ListingForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => { if (!current[key]) return current; const next = { ...current }; delete next[key]; return next; });
  };

  const showErrors = (found: FieldErrors) => {
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) window.requestAnimationFrame(() => document.getElementById(`listing-${first}`)?.focus());
  };

  const goTo = (index: number) => { setErrors({}); setStep(index); };

  const suggestCities = (value: string) => {
    const version = ++cityLookup.current;
    if (value.trim().length < 2) { setCityOptions([]); return; }
    liveRequest<CityOption[]>(`/cities?${new URLSearchParams({ q: value })}`)
      .then((items) => { if (version === cityLookup.current) setCityOptions(items); })
      .catch(() => { /* Suggestions are optional; the city is still checked on Continue. */ });
  };

  /** Confirms the city against the supported list and stores its canonical spelling. */
  const checkCity = async (): Promise<FieldErrors> => {
    try {
      const [match] = await liveRequest<CityOption[]>(`/cities?${new URLSearchParams({ q: form.city, exact: "1" })}`);
      if (!match) return { city: "Choose a city from the suggestions, for example Bengaluru or Pune." };
      if (match.value !== form.city) setForm((current) => ({ ...current, city: match.value }));
    } catch {
      // If the lookup is unavailable the server checks the city again on publish.
    }
    return {};
  };

  const next = async () => {
    let found = validateSection(form, section.key, today);
    if (section.key === "schedule" && !found.city) {
      setChecking(true);
      found = { ...found, ...(await checkCity()) };
      setChecking(false);
    }
    if (Object.keys(found).length) { showErrors(found); return; }
    setReached((current) => Math.max(current, step + 1));
    goTo(step + 1);
  };

  const saveDraft = async () => {
    if (!form.title.trim()) { goTo(0); showErrors({ title: "Add a title before saving a draft." }); return; }
    setSaving(true);
    try {
      const saved = await livePost<Draft>("/host/drafts", { id: draftId, data: form });
      setDraftId(saved.id);
      // Keep the draft in the URL so a refresh reopens it.
      window.history.replaceState(null, "", `/create?draft=${encodeURIComponent(saved.id)}`);
      setNotice("Draft saved. You'll find it under Current in Host studio.");
    } catch (error) { showError(error); }
    finally { setSaving(false); }
  };

  const publish = () => {
    for (let i = 0; i < last; i++) {
      const found = validateSection(form, SECTIONS[i].key, today);
      if (Object.keys(found).length) {
        goTo(i);
        showErrors(found);
        showError(`Fix the highlighted fields in “${SECTIONS[i].label}” before publishing.`);
        return;
      }
    }
    if (form.pricing === "venue" && Number(form.price) > 0 && form.payMode !== "venue" && gatewayConnected === false) {
      goTo(3);
      showError("Connect Razorpay under Price to take payments online, or choose pay at the venue.");
      return;
    }
    if (editing) {
      // The server enforces these too; checking here keeps the error next to the field.
      if (Number(form.capacity) - 1 < seatsTaken) { goTo(3); showErrors({ capacity: `${seatsTaken} ${seatsTaken === 1 ? "place is" : "places are"} already taken, so the group can't be smaller than ${seatsTaken + 1} including you.` }); return; }
      const before = original?.pricing === "venue" ? Number(original.price) : 0;
      const after = form.pricing === "venue" ? Number(form.price) : 0;
      if (locked && after > before) { goTo(3); showErrors({ price: "The price can't go up once guests have joined. You can lower it or keep it." }); return; }
      let result: { changed: string[]; told: number } | null = null;
      run(async () => { result = await liveRequest<{ changed: string[]; told: number }>(`/events/${encodeURIComponent(editId)}`, { method: "PATCH", body: JSON.stringify(toEventPayload(form, userId)) }); },
        "Changes saved.")
        .then((saved) => {
          if (!saved) return;
          const outcome = result as { changed: string[]; told: number } | null;
          go("event", editId, "", true);
          if (outcome?.told) setNotice(`Changes saved. ${outcome.told} ${outcome.told === 1 ? "guest was" : "guests were"} told about the new ${outcome.changed.map((c) => c === "when" ? "date and time" : "place").join(" and ")}.`);
        });
      return;
    }
    let created: Event | null = null;
    run(async () => { created = await livePost<Event>("/events", { ...toEventPayload(form, userId), draftId }); }, "Gathering published.")
      .then((saved) => { if (saved && created) go("event", (created as Event).id, "", true); });
  };

  const uploadCover = async (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { showErrors({ photo: "Use a JPEG, PNG or WebP image." }); return; }
    setUploading(true);
    try {
      const body = new FormData();
      const { cover, thumb } = await prepareCover(file);
      body.append("file", cover, "cover.jpg");
      body.append("thumb", thumb, "cover-thumb.jpg");
      const { url } = await liveRequest<{ url: string }>("/uploads/cover", { method: "POST", body });
      set("photo", url);
    } catch (error) { showErrors({ photo: (error as Error).message || "The image could not be uploaded." }); }
    finally { setUploading(false); }
  };

  if (!profile?.hostVerified) {
    return <section className="live-panel"><h1>Host a new gathering</h1>
      <div className="live-next-step"><p>Verify your identity with Aadhaar through DigiLocker before publishing a gathering. It takes about a minute.</p><button className="primary" onClick={() => go("host", "")}>Verify your identity</button></div>
    </section>;
  }
  if (loading) return <section className="live-panel"><p role="status">{editId ? "Loading your gathering…" : "Loading your draft…"}</p></section>;
  if (editId && !editing) return <section className="live-panel"><button className="back" onClick={() => go("host", "")}>← Host studio</button><p>That gathering can&apos;t be edited. It may have started or been cancelled.</p></section>;
  const toldAbout = editing && original ? majorChanges(original, form) : [];

  const questionsLeft = MAX_QUESTIONS - form.questions.length;

  return <section className="live-create">
    <button className="back" onClick={() => go("host", editId)}>← Host studio</button>
    <h1>{editing ? "Edit gathering" : draftId ? "Finish your draft" : "Host a new gathering"}</h1>
    {editing && locked && <p className="live-hint live-edit-note">{editRequests.length} {editRequests.length === 1 ? "person has" : "people have"} asked to join, so who can join and the questions stay as they are, places can&apos;t go below those taken, and the price can&apos;t go up. If you change the date, time or place, they&apos;ll all be told.</p>}
    <div className="live-create-layout">
      <nav className="live-stepper" aria-label="Listing sections">
        <div className="live-stepper-progress" aria-hidden="true"><span style={{ width: `${((step + 1) / SECTIONS.length) * 100}%` }} /></div>
        <ol>
          {SECTIONS.map((item, index) => {
            const done = index < step || (index <= reached && index !== step);
            return <li key={item.key}>
              <button type="button" aria-current={index === step ? "step" : undefined} disabled={index > reached} onClick={() => goTo(index)} data-done={done || undefined}>
                <span className="live-stepper-index" aria-hidden="true">{done ? "✓" : index + 1}</span>
                <span className="live-stepper-text"><strong>{item.label}</strong><small>{item.hint}</small></span>
              </button>
            </li>;
          })}
        </ol>
      </nav>

      <form className="live-create-card" noValidate onSubmit={(e) => { e.preventDefault(); if (step < last) void next(); else publish(); }}>
        <p className="live-create-count">Step {step + 1} of {SECTIONS.length}</p>
        <h2 ref={headingRef} tabIndex={-1}>{section.label}</h2>

        {section.key === "basics" && <>
          <Field id="listing-title" label="Title" hint={`${form.title.length}/90`} error={errors.title}>
            <input {...describe("listing-title", true, errors.title)} value={form.title} maxLength={90} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Board games and chai" />
          </Field>
          <Field id="listing-category" label="Category">
            <select id="listing-category" value={form.category} onChange={(e) => set("category", e.target.value)}>{LIVE_CATEGORIES.map((name) => <option key={name}>{name}</option>)}</select>
          </Field>
          <Field id="listing-description" label="Description" hint={`What will you do, who is it for, what should people bring? ${form.description.length}/1200`} error={errors.description}>
            <textarea {...describe("listing-description", true, errors.description)} value={form.description} maxLength={1200} rows={6} onChange={(e) => set("description", e.target.value)} />
          </Field>
          <div className="live-field">
            <span className="live-field-label" id="listing-photo-label">Cover photo <span className="live-optional">(optional)</span></span>
            <span className="live-hint" id="listing-photo-hint">JPEG, PNG or WebP. Landscape photos look best. Without one, a category picture is used.</span>
            {form.photo ? <div className="live-cover-preview">
              <img src={form.photo} alt="Cover photo preview" />
              <div className="live-cover-actions">
                <label className="secondary live-file-button">Replace<input type="file" accept="image/jpeg,image/png,image/webp" className="live-sr-only" onChange={(e) => void uploadCover(e.target.files?.[0])} /></label>
                <button type="button" className="secondary live-danger" onClick={() => set("photo", "")}>Remove</button>
              </div>
            </div> : <label className="live-cover-drop" aria-busy={uploading || undefined}>
              <input id="listing-photo" type="file" accept="image/jpeg,image/png,image/webp" className="live-sr-only" aria-labelledby="listing-photo-label" aria-describedby={`listing-photo-hint${errors.photo ? " listing-photo-error" : ""}`} disabled={uploading} onChange={(e) => void uploadCover(e.target.files?.[0])} />
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v14H4ZM4 15l5-5 4 4 3-3 4 4M15 9h.01" /></svg>
              <strong>{uploading ? "Uploading…" : "Add a cover photo"}</strong>
              <span>Choose an image from your device</span>
            </label>}
            {errors.photo && <p className="live-field-error" id="listing-photo-error"><ErrorIcon />{errors.photo}</p>}
          </div>
        </>}

        {section.key === "schedule" && <>
          <div className="live-field-row">
            <Field id="listing-date" label="Date" error={errors.date}><input {...describe("listing-date", false, errors.date)} onClick={openPicker} type="date" min={today} value={form.date} onChange={(e) => set("date", e.target.value)} /></Field>
            <Field id="listing-time" label="Start time" error={errors.time}><input {...describe("listing-time", false, errors.time)} onClick={openPicker} type="time" value={form.time} onChange={(e) => set("time", e.target.value)} /></Field>
            <Field id="listing-end" label="End time" error={errors.end}><input {...describe("listing-end", false, errors.end)} onClick={openPicker} type="time" value={form.end} onChange={(e) => set("end", e.target.value)} /></Field>
          </div>
          <p className="live-hint">Times are in IST.</p>
          <div className="live-field-row live-field-row--2">
            <Field id="listing-city" label="City" error={errors.city}>
              <input {...describe("listing-city", false, errors.city)} value={form.city} maxLength={80} list="live-city-options" autoComplete="off" placeholder="Start typing, e.g. Bengaluru" onChange={(e) => { set("city", e.target.value); suggestCities(e.target.value); }} />
              <datalist id="live-city-options">{cityOptions.map((city) => <option key={`${city.name}-${city.state}-${city.value}`} value={city.value}>{city.name}, {city.state}</option>)}</datalist>
            </Field>
            <Field id="listing-area" label="Neighbourhood" error={errors.area}><input {...describe("listing-area", false, errors.area)} value={form.area} maxLength={60} placeholder="e.g. Indiranagar" onChange={(e) => set("area", e.target.value)} /></Field>
          </div>
          <Field id="listing-meetingPoint" label="Public meeting point (optional)" hint="Shown to everyone, e.g. “Entrance of Cubbon Park metro”." error={errors.meetingPoint}>
            <input {...describe("listing-meetingPoint", true, errors.meetingPoint)} value={form.meetingPoint} maxLength={120} onChange={(e) => set("meetingPoint", e.target.value)} />
          </Field>
          <Field id="listing-address" label="Exact address" hint="Private. Shown only to confirmed guests, on the day of the gathering." error={errors.address}>
            <textarea {...describe("listing-address", true, errors.address)} value={form.address} maxLength={200} rows={3} onChange={(e) => set("address", e.target.value)} />
          </Field>
          <LocationPicker value={form.pin} onChange={(pin) => set("pin", pin)}
            address={[form.address, form.area, form.city].filter((part) => part.trim()).join(", ")} city={form.city} />
        </>}

        {section.key === "eligibility" && <>
          {locked && <p className="live-next-step">Who can join and the questions can&apos;t change now that people have asked to join. Friends can still be switched on or off.</p>}
          <fieldset className="live-choice-group" disabled={locked}>
            <legend>Age limit</legend>
            {([["0", "Everyone"], ["18", "18 and over"], ["21", "21 and over"]] as const).map(([value, label]) =>
              <label key={value} className="live-choice"><input type="radio" name="minAge" value={value} checked={form.minAge === value} onChange={() => set("minAge", value)} /><span>{label}</span></label>)}
            <p className="live-hint">Checked against each guest's date of birth.</p>
          </fieldset>
          <fieldset className="live-choice-group" disabled={locked}>
            <legend>Only for</legend>
            <label className="live-choice"><input type="checkbox" checked={form.studentsOnly} onChange={(e) => set("studentsOnly", e.target.checked)} /><span>Students</span></label>
            <label className="live-choice"><input type="checkbox" checked={form.womenOnly} onChange={(e) => set("womenOnly", e.target.checked)} /><span>Women</span></label>
            <p className="live-hint">Guests confirm this when they ask to join. Mehfil can't verify it, so you may want to check at the door.</p>
          </fieldset>
          <fieldset className="live-choice-group">
            <legend>Friends</legend>
            <label className="live-choice live-choice--described"><input type="checkbox" checked={form.friendsWelcome} onChange={(e) => set("friendsWelcome", e.target.checked)} />
              <span><strong>Guests may bring one friend</strong><span className="live-hint">A guest and their friend count as two places. The friend accepts with their own Mehfil account and gets their own pass; you decide once, for both.</span></span></label>
          </fieldset>
          <fieldset className="live-choice-group" disabled={locked}>
            <legend>Questions for guests <span className="live-optional">(optional, up to {MAX_QUESTIONS})</span></legend>
            <p className="live-hint">Guests answer these when they ask to join. You'll see the answers with each request.</p>
            {form.questions.map((question, index) => {
              const key = `question${index}` as const;
              return <div className="live-question" key={index}>
                <Field id={`listing-${key}`} label={`Question ${index + 1}`} error={errors[key]}>
                  <input {...describe(`listing-${key}`, false, errors[key])} value={question} maxLength={200} placeholder="e.g. Have you played Catan before?" onChange={(e) => {
                    const questions = [...form.questions]; questions[index] = e.target.value; set("questions", questions);
                    setErrors((current) => { const next = { ...current }; delete next[key]; return next; });
                  }} />
                </Field>
                <button type="button" className="secondary live-danger" aria-label={`Remove question ${index + 1}`} onClick={() => { set("questions", form.questions.filter((_, i) => i !== index)); setErrors({}); }}>Remove</button>
              </div>;
            })}
            {questionsLeft > 0 && <button type="button" className="secondary" onClick={() => set("questions", [...form.questions, ""])}>+ Add a question</button>}
          </fieldset>
        </>}

        {section.key === "guests" && <>
          <Field id="listing-capacity" label="Total group size, including you" hint="From 2 to 20 people." error={errors.capacity}>
            <input {...describe("listing-capacity", true, errors.capacity)} type="number" inputMode="numeric" min={2} max={20} value={form.capacity} onChange={(e) => set("capacity", e.target.value)} />
          </Field>
          <fieldset className="live-choice-group">
            <legend>How people join</legend>
            <label className="live-choice live-choice--card"><input type="radio" name="joinMode" checked={form.joinMode === "approval"} onChange={() => set("joinMode", "approval")} /><span><strong>I approve each guest</strong><small>You read each request and decide.</small></span></label>
            <label className="live-choice live-choice--card"><input type="radio" name="joinMode" checked={form.joinMode === "open"} onChange={() => set("joinMode", "open")} /><span><strong>Anyone can join until it's full</strong><small>Places are confirmed straight away.</small></span></label>
          </fieldset>
          <fieldset className="live-choice-group">
            <legend>Price</legend>
            <label className="live-choice live-choice--card"><input type="radio" name="pricing" checked={form.pricing === "free"} onChange={() => set("pricing", "free")} /><span><strong>Free</strong></span></label>
            <label className="live-choice live-choice--card"><input type="radio" name="pricing" checked={form.pricing === "venue"} onChange={() => set("pricing", "venue")} /><span><strong>Priced</strong><small>Guests pay you at the venue, or online through Razorpay.</small></span></label>
            {form.pricing === "venue" && <div className="live-field-row live-field-row--2">
              <Field id="listing-price" label="Price per guest (₹)" error={errors.price}>
                <span className="live-prefix-field"><span aria-hidden="true">₹</span><input {...describe("listing-price", false, errors.price)} type="number" inputMode="numeric" min={1} max={100000} value={form.price} onChange={(e) => set("price", e.target.value)} /></span>
              </Field>
              <Field id="listing-includes" label="What's included (optional)" hint="e.g. Chai and snacks" error={errors.includes}>
                <input {...describe("listing-includes", true, errors.includes)} value={form.includes} maxLength={300} onChange={(e) => set("includes", e.target.value)} />
              </Field>
            </div>}
          </fieldset>
          {form.pricing === "venue" && <fieldset className="live-choice-group">
            <legend>How guests pay</legend>
            {locked && editing && <p className="live-hint">People have asked to join, so how they pay stays as it is.</p>}
            {([
              ["venue", "At the venue", "Guests pay you in person, by cash or UPI. You can mark who's paid in Host studio."],
              ["online", "Full amount online", "Guests pay through Razorpay to confirm their place, within 24 hours. Refunds are automatic."],
              ["deposit", "Half online, half at the venue", "Guests pay half through Razorpay to confirm, and the rest to you in person."],
            ] as const).map(([value, title, hint]) => <label key={value} className="live-choice live-choice--card">
              <input type="radio" name="payMode" checked={form.payMode === value} disabled={locked && editing && form.payMode !== value} onChange={() => set("payMode", value)} />
              <span><strong>{title}</strong><small>{hint}</small></span>
            </label>)}
            {form.payMode !== "venue" && <GatewaySettings onStatus={setGatewayConnected}
              intro="Guests pay into your own Razorpay account, plus a small payment fee they see at checkout. Unpaid places are released after 24 hours (sooner close to the gathering) and go to the waitlist." />}
          </fieldset>}
          <Field id="listing-rules" label="House rules" error={errors.rules}>
            <textarea {...describe("listing-rules", false, errors.rules)} value={form.rules} maxLength={1000} rows={4} placeholder="e.g. Arrive on time, be kind to first-timers." onChange={(e) => set("rules", e.target.value)} />
          </Field>
        </>}

        {section.key === "review" && editing && <p className="live-next-step" role="status">{toldAbout.length
          ? `When you save, everyone who has asked to join will be told about the new ${toldAbout.map((c) => c === "when" ? "date and time" : "place").join(" and ")}. Confirmed guests keep their place and can give it up in one tap.`
          : "Nothing here changes the date, time or place, so guests won't get a notice."}</p>}
        {section.key === "review" && <div className="live-review">
          {form.photo && <img className="live-review-cover" src={form.photo} alt="Cover photo" />}
          <ReviewBlock title="Basics" onEdit={() => goTo(0)} rows={[["Title", form.title], ["Category", form.category], ["Description", form.description]]} />
          <ReviewBlock title="Schedule and venue" onEdit={() => goTo(1)} rows={[
            ["When", form.date ? `${dateLabel(form.date)} · ${form.time ? timeLabel(form.time) : ""}–${form.end ? timeLabel(form.end) : ""} IST` : ""],
            ["Where", [form.area, form.city].filter(Boolean).join(", ")],
            ["Meeting point", form.meetingPoint || "Not set"],
            ["Exact address (private)", form.address],
            ["Map pin (private)", form.pin ? "Set" : "Not set"],
          ]} />
          <ReviewBlock title="Who can join" onEdit={() => goTo(2)} rows={[
            ["Age", form.minAge === "0" ? "Everyone" : `${form.minAge} and over`],
            ["Only for", [form.studentsOnly && "Students", form.womenOnly && "Women"].filter(Boolean).join(", ") || "Anyone"],
            ["Friends", form.friendsWelcome ? "Guests may bring one friend" : "One person per request"],
            ["Questions", form.questions.filter((q) => q.trim()).join(" · ") || "None"],
          ]} />
          <ReviewBlock title="Guests and price" onEdit={() => goTo(3)} rows={[
            ["Group size", `${form.capacity} including you`],
            ["Joining", form.joinMode === "open" ? "Anyone can join until it's full" : "You approve each guest"],
            ["Price", form.pricing === "venue" && Number(form.price) > 0 ? `${priceText(Number(form.price), form.payMode)}${form.includes ? ` · includes ${form.includes}` : ""}` : "Free"],
            ["House rules", form.rules],
          ]} />
        </div>}

        <div className="live-create-actions">
          {step > 0 && <button type="button" className="secondary" onClick={() => goTo(step - 1)}>Back</button>}
          <span className="live-create-actions-spacer" />
          {!editing && <button type="button" className="secondary" disabled={saving || busy} aria-busy={saving || undefined} onClick={() => void saveDraft()}>{saving ? "Saving…" : "Save draft"}</button>}
          {step < last
            ? <button type="submit" className="primary" disabled={checking || uploading} aria-busy={checking || undefined}>Continue</button>
            : <button type="submit" className="primary" disabled={busy}>{editing ? "Save changes" : "Publish gathering"}</button>}
        </div>
      </form>
    </div>
  </section>;
}

function ReviewBlock({ title, rows, onEdit }: { title: string; rows: [string, string][]; onEdit: () => void }) {
  return <section className="live-review-block">
    <header><h3>{title}</h3><button type="button" className="live-link-button" onClick={onEdit} aria-label={`Edit ${title.toLowerCase()}`}>Edit</button></header>
    <dl>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || <span className="live-missing">Missing</span>}</dd></div>)}</dl>
  </section>;
}

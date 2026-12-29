"use client";

import { useEffect, useRef, useState } from "react";
import type { Event } from "@/types/domain";
import { timeLabel } from "@/lib/formatters";
import { livePost, liveRequest } from "@/lib/api/live";
import { eventHasStarted } from "@/lib/live-flow";
import { dropUnfinished, keepUnfinished, readUnfinished } from "@/lib/hosting-setup";
import { LIVE_CATEGORIES } from "@/lib/live-categories";
import { Icon, MOST_DOTS, SeatDots } from "@/components/live/Art";
import CityField, { type CityOption } from "@/components/live/CityField";
import HostStart from "@/components/live/HostStart";
import { useLive } from "@/components/live/LiveContext";
import LocationPicker from "@/components/live/LocationPicker";
import { openPicker } from "@/components/live/openPicker";
import { GatewaySettings } from "@/components/live/Payments";
import { useReturned } from "@/components/live/useReturned";
import { profileIsComplete } from "@/lib/live-flow";
import Cover from "@/components/ui/Cover";
import GatheringCard from "@/components/ui/GatheringCard";
import {
  SECTIONS, emptyListing, lengthText, listingForEdit, listingFromDraft, listingFromEvent, majorChanges, publishProblem, toEventPayload, validateSection,
  type FieldErrors, type ListingForm,
} from "@/components/live/listing";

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
  throw new Error("too large");
}

/**
 * Shrink large photos in the browser so uploads stay under 2 MB, and make an 800 px copy
 * for listing cards, which download a fraction of the full cover.
 */
async function prepareCover(file: File): Promise<{ cover: Blob; thumb: Blob }> {
  const bitmap = await createImageBitmap(file);
  return { cover: await resizeTo(bitmap, 1600, MAX_UPLOAD), thumb: await resizeTo(bitmap, 800, MAX_THUMB) };
}


function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: React.ReactNode; error?: string; children: React.ReactNode }) {
  return <div className="mf-group">
    <label className="mf-field" htmlFor={id}>{label}</label>
    {children}
    {hint && <p className="mf-hint" id={`${id}-hint`}>{hint}</p>}
    {error && <p className="mf-error" id={`${id}-error`}>{error}</p>}
  </div>;
}

/** Props that connect an input to its hint and error text. */
const describe = (id: string, hint: boolean, error?: string) => ({
  id, className: "mf-input", "aria-invalid": error ? true : undefined,
  "aria-describedby": [hint ? `${id}-hint` : "", error ? `${id}-error` : ""].filter(Boolean).join(" ") || undefined,
});

/** "Sunday 3 January" */
const longDate = (date: string) => new Date(`${date}T12:00:00+05:30`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" });
const placesTaken = (n: number) => `${n} ${n === 1 ? "place is" : "places are"} already taken, so the group can't be smaller than ${n + 1} including you.`;
const named = (changes: string[]) => changes.map((c) => c === "when" ? "date and time" : "place").join(" and ");
const words = (error: unknown) => (error as Error)?.message || "";
const last = SECTIONS.length - 1;
const GROUP = SECTIONS.findIndex((s) => s.key === "guests");

export default function CreateView() {
  const { profile, userId, busy, setBusy, reload, go, linkTo, setNotice, today, nowTime, route, state } = useLive();
  const ready = profileIsComplete(profile);
  const [form, setForm] = useState<ListingForm>(emptyListing);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(0);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [loading, setLoading] = useState<"no" | "yes" | "failed" | "missing">(route.id ? "yes" : "no");
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  /** Why the draft isn't saved, or why publishing didn't work. Shown by the buttons. */
  const [problem, setProblem] = useState("");
  /** The photo as it is on this device, shown while it uploads. */
  const [uploading, setUploading] = useState("");
  const [restored, setRestored] = useState(false);
  /** The form as last saved or loaded. Anything different is unsaved work. */
  const [stored, setStored] = useState(() => JSON.stringify(emptyListing));
  const [original, setOriginal] = useState<ListingForm | null>(null);
  // Whether guests can pay this host online. null until loaded.
  const [gatewayConnected, setGatewayConnected] = useState<boolean | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const previousStep = useRef(step);
  const fixFirst = useRef("");
  const upload = useRef(0);
  const loaded = useRef(false);
  const finished = useRef(false);
  const connecting = useRef(false);
  const saveQueue = useRef<Promise<unknown>>(Promise.resolve());

  const section = SECTIONS[step];
  // Editing a published gathering (?draft=edit:<eventId>), or starting from a past one (?draft=copy:<eventId>).
  const editId = route.id.startsWith("edit:") ? route.id.slice(5) : "";
  const copyId = route.id.startsWith("copy:") ? route.id.slice(5) : "";
  const editing = editId ? state.events.find((e) => e.id === editId && e.host === userId && e.status !== "cancelled" && !eventHasStarted(e.date, e.time, today, nowTime)) : undefined;
  const editRequests = state.requests.filter((r) => r.eventId === editId && ["pending", "approved", "waitlisted"].includes(r.status));
  const locked = Boolean(editing) && editRequests.length > 0;
  const seatsTaken = editRequests.filter((r) => r.status === "approved").reduce((sum, r) => sum + (r.seats ?? 1), 0);
  const unsaved = JSON.stringify(form) !== stored;

  const latest = useRef({ form, draftId, step, unsaved, userId, uploading });
  latest.current = { form, draftId, step, unsaved, userId, uploading };

  // ---- Opening: a new form, a draft, a copy, an edit, or what was left unfinished in this tab ----
  const open = async (fresh = false) => {
    const start = (data: ListingForm, at = 0, id: string | null = null) => {
      setForm(data); setStored(JSON.stringify(data)); setDraftId(id); setStep(at); setErrors({});
      setReached(route.id ? last : 0);
      setLoading("no");
    };
    setRestored(false);
    if (fresh) dropUnfinished(window.sessionStorage);
    if (editing) setOriginal(listingForEdit(editing));
    const unfinished = readUnfinished<ListingForm>(window.sessionStorage, userId);
    if (unfinished?.route === route.id && (!editId || editing)) {
      dropUnfinished(window.sessionStorage);
      setForm(listingFromDraft(unfinished.form));
      if (editing) setStored(JSON.stringify(listingForEdit(editing)));
      setDraftId(unfinished.draftId);
      setReached(route.id ? last : unfinished.step);
      setStep(unfinished.step);
      setRestored(!unfinished.connecting);
      setLoading("no");
      return;
    }
    if (editId) { if (editing) start(listingForEdit(editing)); else setLoading("missing"); return; }
    if (copyId) {
      const source = state.events.find((e) => e.id === copyId);
      if (source) start(listingFromEvent(source), 1); else setLoading("missing"); // Only the date is missing.
      return;
    }
    if (!route.id) { start(emptyListing); return; }
    setLoading("yes");
    try {
      const draft = (await liveRequest<Draft[]>("/host/drafts")).find((d) => d.id === route.id);
      if (draft) start(listingFromDraft(draft.data), 0, draft.id); else setLoading("missing");
    } catch { setLoading("failed"); }
  };
  useEffect(() => {
    // Once only: signing in again in another tab reloads the profile, and must not undo what's typed here.
    if (!ready || loaded.current) return;
    loaded.current = true;
    void open();
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // Moving between steps hides the button that had focus: go to the field that needs fixing, or the new step's heading.
  useEffect(() => {
    const field = fixFirst.current && document.getElementById(fixFirst.current);
    const moved = previousStep.current !== step;
    previousStep.current = step;
    fixFirst.current = "";
    if (moved) window.scrollTo(0, 0);
    if (field) field.focus(); else if (moved) heading.current?.focus({ preventScroll: true });
  }, [step, errors]);

  // ---- Saving the draft ----
  /** One save at a time, so two quick ones can't make two drafts. */
  const store = () => {
    const job = saveQueue.current.then(async () => {
      const data = latest.current.form;
      const send = (id: string | null) => livePost<Draft>("/host/drafts", { id, data });
      const id = latest.current.draftId;
      // Deleted from another tab or phone: keep this copy as a new draft.
      const saved = await send(id).catch((error) => { if (id && /draft not found/i.test(words(error))) return send(null); throw error; });
      latest.current.draftId = saved.id;
      setDraftId(saved.id);
      setStored(JSON.stringify(data));
      return saved.id;
    });
    saveQueue.current = job.catch(() => undefined);
    return job;
  };
  const save = async () => {
    setSaving(true);
    try {
      const id = await store();
      setProblem("");
      // Keep the draft in the address so a refresh reopens it.
      if (!finished.current) window.history.replaceState(null, "", `/create?draft=${encodeURIComponent(id)}`);
      return id;
    } catch (error) {
      setProblem(/up to \d+ drafts/i.test(words(error)) ? "This isn't saved. You have as many drafts as you can keep, so delete one in Host studio first." : "This isn't saved yet. Check your connection and try again.");
      return null;
    } finally { setSaving(false); }
  };
  const saveDraft = async () => {
    if (!form.title.trim()) { goTo(0); showErrors({ title: "Add a title, so you can find the draft again." }); return; }
    if (await save()) setNotice("Draft saved. You'll find it in Host studio.");
  };
  // Once there is a draft, it keeps up with the form by itself.
  useEffect(() => {
    if (!draftId || !unsaved || !form.title.trim() || busy) return;
    const timer = window.setTimeout(() => void save(), 2500);
    return () => window.clearTimeout(timer);
  }, [form, draftId, unsaved, busy]); // eslint-disable-line react-hooks/exhaustive-deps

  // Leaving with something unsaved: this tab keeps it for an hour, and with a title it is saved as a draft too.
  useEffect(() => {
    const keep = () => {
      const now = latest.current;
      if (finished.current || !now.unsaved || !now.userId) return false;
      keepUnfinished(window.sessionStorage, { userId: now.userId, route: editId ? route.id : now.draftId || route.id, draftId: now.draftId, step: now.step, form: now.form, connecting: connecting.current });
      return true;
    };
    window.addEventListener("pagehide", keep);
    return () => {
      window.removeEventListener("pagehide", keep);
      if (!keep()) return;
      finished.current = true;
      if (editId || !latest.current.form.title.trim()) return;
      store().then(() => { dropUnfinished(window.sessionStorage); setNotice("Draft saved. You'll find it in Host studio."); }).catch(() => undefined);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** Connecting Razorpay leaves Mehfil, and signing up there can take days: keep the form here and as a draft. */
  const keepBeforeLeaving = async () => {
    const id = editId ? null : await save();
    connecting.current = true;
    keepUnfinished(window.sessionStorage, { userId, route: editId ? route.id : id || draftId || route.id, draftId: id || draftId, step, form, connecting: true });
  };
  useReturned(() => { connecting.current = false; dropUnfinished(window.sessionStorage); }); // They pressed Back, and the form is still here.

  // ---- Filling in ----
  const set = <K extends keyof ListingForm>(key: K, value: ListingForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    clearError(key);
  };
  const clearError = (key: keyof FieldErrors) => setErrors((current) => { if (!current[key]) return current; const next = { ...current }; delete next[key]; return next; });
  const showErrors = (found: FieldErrors) => {
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) fixFirst.current = `listing-${first}`;
  };
  const goTo = (index: number) => { setErrors({}); setProblem(""); setStep(index); };

  /** Confirms the city against the supported list and stores its usual spelling. */
  const checkCity = async (): Promise<FieldErrors> => {
    try {
      const [match] = await liveRequest<CityOption[]>(`/cities?${new URLSearchParams({ q: form.city, exact: "1" })}`);
      if (!match) return { city: "We don't know that city. Choose one from the list as you type." };
      if (match.value !== form.city) setForm((current) => ({ ...current, city: match.value }));
    } catch { /* The server checks the city again on publish. */ }
    return {};
  };

  /** What's wrong with one step, including the limits on a gathering people have already joined. */
  const check = (index: number): FieldErrors => {
    const found = validateSection(form, SECTIONS[index].key, today, nowTime);
    if (index !== GROUP) return found;
    if (form.pricing === "venue" && form.payMode !== "venue" && gatewayConnected === false) found.payMode = "Connect Razorpay to take payments online, or choose At the venue.";
    if (editing && !found.capacity && Number(form.capacity) - 1 < seatsTaken) found.capacity = placesTaken(seatsTaken);
    if (locked && !found.price && form.pricing === "venue" && Number(form.price) > (original?.pricing === "venue" ? Number(original.price) : 0)) found.price = "The price can't go up once people have asked to join. You can lower it or keep it.";
    return found;
  };

  const next = async () => {
    if (checking) return;
    let found = check(step);
    if (section.key === "schedule" && !found.city) {
      setChecking(true);
      found = { ...found, ...(await checkCity()) };
      setChecking(false);
    }
    if (Object.keys(found).length) { showErrors(found); return; }
    setReached((current) => Math.max(current, step + 1));
    goTo(step + 1);
    if (!editing) window.setTimeout(() => void save(), 0); // After the city's spelling is in.
  };

  const publish = async () => {
    if (busy) return;
    if (uploading) { setProblem("Your photo is still uploading. Give it a moment."); return; }
    for (let i = 0; i < last; i++) {
      const found = check(i);
      if (Object.keys(found).length) { goTo(i); showErrors(found); return; }
    }
    setBusy(true);
    setProblem("");
    setNotice("");
    let id = editId;
    let done = "Your gathering is live.";
    try {
      await saveQueue.current; // So the draft being saved is the one that's removed.
      if (editing) {
        const { changed, told } = await liveRequest<{ changed: string[]; told: number }>(`/events/${encodeURIComponent(editId)}`, { method: "PATCH", body: JSON.stringify(toEventPayload(form, userId)) });
        done = `Changes saved.${told ? ` ${told} ${told === 1 ? "guest was" : "guests were"} told about the new ${named(changed)}.` : ""}`;
      } else {
        id = (await livePost<Event>("/events", { ...toEventPayload(form, userId), draftId: latest.current.draftId })).id;
      }
    } catch (error) {
      setBusy(false);
      const { step: key, field, text } = publishProblem(words(error));
      const at = SECTIONS.findIndex((s) => s.key === key);
      if (at >= 0) goTo(at);
      if (field) showErrors({ [field]: text });
      else setProblem(text || (error instanceof TypeError ? `The connection dropped. Check Host studio in case it went through, then try again.` : `That didn't ${editing ? "save" : "publish"}. Everything you've written is still here, so try again in a minute.`));
      return;
    }
    finished.current = true;
    dropUnfinished(window.sessionStorage);
    const fresh = await reload().then(() => true, () => false);
    setBusy(false);
    go("event", id, "", true);
    setNotice(fresh ? done : `${done} The latest information could not be loaded. Reload the page to see it.`);
  };

  const uploadCover = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    input.value = ""; // So choosing the same photo again works.
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { setErrors({ photo: "That file type doesn't work here. Use a JPEG, PNG or WebP photo." }); return; }
    const version = ++upload.current;
    const local = URL.createObjectURL(file);
    clearError("photo");
    setUploading(local);
    try {
      const prepared = await prepareCover(file).catch(() => { throw new Error("unreadable"); });
      const body = new FormData();
      body.append("file", prepared.cover, "cover.jpg");
      body.append("thumb", prepared.thumb, "cover-thumb.jpg");
      const { url } = await liveRequest<{ url: string }>("/uploads/cover", { method: "POST", body });
      if (version === upload.current) set("photo", url);
    } catch (error) {
      if (version === upload.current) setErrors((current) => ({ ...current, photo: words(error) === "unreadable" ? "We couldn't open that photo. Try another one."
        : /a lot of cover photos/i.test(words(error)) ? "You've added a lot of photos today. Try again tomorrow." : "Your photo didn't upload. Check your connection and try again." }));
    } finally {
      if (version === upload.current) setUploading("");
      URL.revokeObjectURL(local);
    }
  };

  if (!profile || !ready) return <HostStart />;
  if (loading === "yes") return <section className="mf cr-state"><p role="status">Opening your draft</p></section>;
  if (loading === "failed") return <section className="mf disc-empty"><h1>Your draft didn&apos;t load</h1><p>It&apos;s still saved. Check your connection and try again.</p><button className="mf-btn" onClick={() => void open()}>Try again</button></section>;
  if (loading === "missing" || (editId && !editing && !finished.current)) return <section className="mf disc-empty">
    <h1>{editId ? "This gathering can't be changed" : copyId ? "That gathering isn't here" : "That draft isn't here"}</h1>
    <p>{editId ? "It has started or been cancelled." : copyId ? "You can still start a new one." : "It was published or deleted."}</p>
    <a className="mf-btn" {...linkTo("host")}>Back to Host studio</a>
  </section>;

  const photo = uploading || form.photo;
  const preview = <GatheringCard heading="h2" event={{
    title: form.title.trim() || "Your title", category: form.category || "Mehfil", photo: photo || undefined,
    date: form.date, time: form.time, area: form.area.trim() || "Neighbourhood", city: form.city.trim() || undefined,
    priceInr: form.pricing === "venue" ? Number(form.price) || 0 : 0, spotsLeft: Math.max(0, (Number(form.capacity) || 0) - 1) || undefined,
    hostInfo: { name: firstAndInitial(profile.name), hosted: 0, ratingCount: 0 },
  }} />;
  const when = form.date && form.time && form.end > form.time ? `${longDate(form.date)}, ${timeLabel(form.time)} to ${timeLabel(form.end)}` : "";
  const toldAbout = editing && original ? majorChanges(original, form) : [];
  const capacity = Number(form.capacity) || 0;
  const resize = (by: number) => set("capacity", String(Math.max(2, (capacity || 2) + by)));

  return <div className="mf cr">
    <div className="cr-top">
      <a className="ev-round" {...linkTo("host", editId)}><Icon name="back" />Host studio</a>
      {!editing && <button type="button" className="mf-btn mf-btn--quiet mf-btn--small" disabled={busy} aria-busy={saving || undefined} onClick={() => void saveDraft()}>
        {saving ? "Saving" : draftId && !unsaved ? <><Icon name="check" />Draft saved</> : "Save draft"}</button>}
    </div>

    <nav className="cr-steps" aria-label="Steps"><ol>
      {SECTIONS.map((item, index) => <li key={item.key}>
        <button type="button" aria-current={index === step ? "step" : undefined} disabled={index > reached} data-done={index <= reached || undefined} onClick={() => goTo(index)}><span>{item.label}</span></button>
      </li>)}
    </ol></nav>

    <form className="cr-form" noValidate onSubmit={(e) => { e.preventDefault(); if (step < last) void next(); else void publish(); }}>
      <header>
        <p className="cr-count">{editing ? "Editing" : "New gathering"}, step {step + 1} of {SECTIONS.length}</p>
        <h1 ref={heading} tabIndex={-1}>{section.title}</h1>
      </header>
      {restored && <p className="ev-status"><span>We kept what you&apos;d written. <button type="button" className="live-link-button" onClick={() => void open(true)}>{editing ? "Undo my changes" : draftId || copyId ? "Go back to the saved one" : "Start again"}</button></span></p>}
      {copyId && step === 1 && !form.date && <p className="ev-status">Everything is copied from last time. Pick a new date and check the rest.</p>}
      {locked && step === 0 && <p className="ev-status">{editRequests.length} {editRequests.length === 1 ? "person has" : "people have"} asked to join, so some things have to stay as they are. If you change the date, time or place, we&apos;ll tell them.</p>}

      {section.key === "basics" && <>
        <fieldset className="mf-group cr-photo">
          <legend className="mf-field">Cover photo (optional)</legend>
          <div className="cr-photo-now"><Cover event={{ category: form.category, title: form.title, photo: photo || undefined }} /></div>
          <div className="cr-photo-actions">
            <label className="mf-btn mf-btn--quiet"><Icon name="photo" />{uploading ? "Uploading" : photo ? "Change photo" : "Add a photo"}
              <input id="listing-photo" type="file" accept="image/jpeg,image/png,image/webp" className="live-sr-only" aria-describedby={`listing-photo-hint${errors.photo ? " listing-photo-error" : ""}`} onChange={(e) => void uploadCover(e.target)} /></label>
            {photo && !uploading && <button type="button" className="live-link-button" onClick={() => set("photo", "")}>Remove</button>}
          </div>
          <p className="mf-hint" id="listing-photo-hint">{photo ? "Everyone sees this, so choose one where people are happy to be seen." : "A photo of the place or last time works best. Without one, we show this."}</p>
          {errors.photo && <p className="mf-error" id="listing-photo-error" role="alert">{errors.photo}</p>}
        </fieldset>
        <Field id="listing-title" label="Title" error={errors.title} hint={form.title.length > 60 ? `${90 - form.title.length} characters left` : "Say what you'll do, like Carrom and chai on the terrace."}>
          <input {...describe("listing-title", true, errors.title)} value={form.title} maxLength={90} autoComplete="off" onChange={(e) => set("title", e.target.value)} />
        </Field>
        <fieldset className="mf-group">
          <legend className="mf-field">Category</legend>
          <div className="mf-picks">{LIVE_CATEGORIES.map((name, i) => <label key={name}>
            <input id={i ? undefined : "listing-category"} type="radio" name="category" value={name} checked={form.category === name} aria-describedby={errors.category ? "listing-category-error" : undefined} onChange={() => set("category", name)} /><span>{name}</span>
          </label>)}</div>
          {errors.category && <p className="mf-error" id="listing-category-error">{errors.category}</p>}
        </fieldset>
        <Field id="listing-description" label="Description" error={errors.description} hint={form.description.length > 1000 ? `${1200 - form.description.length} characters left` : "What happens, who it suits, and what to bring."}>
          <textarea {...describe("listing-description", true, errors.description)} value={form.description} maxLength={1200} rows={6} onChange={(e) => set("description", e.target.value)} />
        </Field>
      </>}

      {section.key === "schedule" && <>
        <div className="mf-group">
          <div className="cr-when">
            <Field id="listing-date" label="Date" error={errors.date}><input {...describe("listing-date", false, errors.date)} onClick={openPicker} type="date" min={today} value={form.date} onChange={(e) => set("date", e.target.value)} /></Field>
            <Field id="listing-time" label="Start time" error={errors.time}><input {...describe("listing-time", false, errors.time)} onClick={openPicker} type="time" value={form.time} onChange={(e) => { set("time", e.target.value); clearError("end"); }} /></Field>
            <Field id="listing-end" label="End time" error={errors.end}><input {...describe("listing-end", false, errors.end)} onClick={openPicker} type="time" value={form.end} onChange={(e) => set("end", e.target.value)} /></Field>
          </div>
          <p className="mf-hint" role="status">{when ? `${when}. That's ${lengthText(form.time, form.end)}, India time.` : "All times are India time."}</p>
        </div>
        <section>
          <h2>Everyone sees</h2>
          <div className="cr-pair">
            <CityField value={form.city} error={errors.city} onChange={(city) => set("city", city)} find={(q) => liveRequest<CityOption[]>(`/cities?${new URLSearchParams({ q })}`)} />
            <Field id="listing-area" label="Neighbourhood" error={errors.area}><input {...describe("listing-area", false, errors.area)} value={form.area} maxLength={60} autoComplete="off" onChange={(e) => set("area", e.target.value)} /></Field>
          </div>
          <Field id="listing-meetingPoint" label="Meeting point (optional)" hint="Somewhere public and easy to find, like the metro entrance." error={errors.meetingPoint}>
            <input {...describe("listing-meetingPoint", true, errors.meetingPoint)} value={form.meetingPoint} maxLength={120} autoComplete="off" onChange={(e) => set("meetingPoint", e.target.value)} />
          </Field>
        </section>
        <section>
          <h2><Icon name="lock" size={24} />Only confirmed guests see, on the day</h2>
          <Field id="listing-address" label="Exact address" hint="Building, floor and anything that helps them find the door." error={errors.address}>
            <textarea {...describe("listing-address", true, errors.address)} value={form.address} maxLength={200} rows={3} onChange={(e) => set("address", e.target.value)} />
          </Field>
          <LocationPicker value={form.pin} onChange={(pin) => set("pin", pin)}
            address={[form.address, form.area, form.city].filter((part) => part.trim()).join(", ")} city={form.city} />
        </section>
      </>}

      {section.key === "eligibility" && <>
        {locked && <p className="ev-status">People have asked to join, so age, groups and questions stay as they are. You can still switch friends on or off.</p>}
        <fieldset className="mf-group" disabled={locked}>
          <legend className="mf-field">Age</legend>
          <div className="mf-picks">{([["0", "Everyone"], ["18", "18 and over"], ["21", "21 and over"]] as const).map(([value, label]) =>
            <label key={value}><input type="radio" name="minAge" value={value} checked={form.minAge === value} onChange={() => set("minAge", value)} /><span>{label}</span></label>)}</div>
          <p className="mf-hint">We check this against each guest&apos;s date of birth.</p>
        </fieldset>
        <fieldset className="mf-group" disabled={locked}>
          <legend className="mf-field">Only for (optional)</legend>
          <div className="mf-picks">
            <label><input type="checkbox" checked={form.studentsOnly} onChange={(e) => set("studentsOnly", e.target.checked)} /><span>Students</span></label>
            <label><input type="checkbox" checked={form.womenOnly} onChange={(e) => set("womenOnly", e.target.checked)} /><span>Women</span></label>
          </div>
          <p className="mf-hint">Guests confirm this themselves when they ask. We can&apos;t check it for you.</p>
        </fieldset>
        <label className="cr-switch">
          <span><strong>Guests may bring one friend</strong><span className="mf-hint">They take two places. You say yes once for both, and the friend joins with their own account and pass.</span></span>
          <input type="checkbox" className="mf-switch" checked={form.friendsWelcome} onChange={(e) => set("friendsWelcome", e.target.checked)} />
        </label>
        <fieldset className="mf-group cr-questions" disabled={locked}>
          <legend className="mf-field">Questions for guests (optional)</legend>
          <p className="mf-hint">Up to {MAX_QUESTIONS}. They answer when they ask to join, and only you see the answers. Something like: have you played before?</p>
          {form.questions.map((question, index) => {
            const key = `question${index}` as const;
            return <div className="cr-question" key={index}>
              <Field id={`listing-${key}`} label={`Question ${index + 1}`} error={errors[key]}>
                <input {...describe(`listing-${key}`, false, errors[key])} value={question} maxLength={200} autoComplete="off" onChange={(e) => {
                  const questions = [...form.questions]; questions[index] = e.target.value; set("questions", questions); clearError(key);
                }} />
              </Field>
              <button type="button" className="ev-round" aria-label={`Remove question ${index + 1}`} onClick={() => { set("questions", form.questions.filter((_, i) => i !== index)); setErrors({}); }}><Icon name="close" /></button>
            </div>;
          })}
          {form.questions.length < MAX_QUESTIONS && <button type="button" className="mf-btn mf-btn--quiet mf-btn--small" onClick={() => {
            const at = form.questions.length;
            set("questions", [...form.questions, ""]);
            window.requestAnimationFrame(() => document.getElementById(`listing-question${at}`)?.focus());
          }}><Icon name="plus" />Add a question</button>}
        </fieldset>
      </>}

      {section.key === "guests" && <>
        <Field id="listing-capacity" label="Group size, including you" error={errors.capacity} hint={capacity >= 2 ? `You and ${(capacity - 1).toLocaleString("en-IN")} ${capacity === 2 ? "guest" : "guests"}.` : "Pick a size or type any number."}>
          <div className="cr-size">
            <button type="button" className="ev-round" aria-label="One fewer" onClick={() => resize(-1)}><Icon name="minus" /></button>
            <input {...describe("listing-capacity", true, errors.capacity)} type="number" inputMode="numeric" min={2} value={form.capacity} onChange={(e) => set("capacity", e.target.value)} />
            <button type="button" className="ev-round" aria-label="One more" onClick={() => resize(1)}><Icon name="plus" /></button>
          </div>
          <div className="mf-picks cr-sizes" role="group" aria-label="Common sizes">{[10, 20, 30, 40, 50, 100].map((size) =>
            <button key={size} type="button" className="mf-chip" aria-pressed={capacity === size} onClick={() => set("capacity", String(size))}>{size}</button>)}</div>
          {capacity >= 2 && capacity <= MOST_DOTS && <SeatDots taken={1} total={capacity} />}
        </Field>
        <fieldset className="mf-group cr-options">
          <legend className="mf-field">How people join</legend>
          <Option name="joinMode" title="I approve each guest" checked={form.joinMode === "approval"} onChange={() => set("joinMode", "approval")}>You read each request and decide.</Option>
          <Option name="joinMode" title="Anyone can join until it's full" checked={form.joinMode === "open"} onChange={() => set("joinMode", "open")}>Places are confirmed straight away.</Option>
        </fieldset>
        <fieldset className="mf-group cr-options">
          <legend className="mf-field">Price</legend>
          <Option name="pricing" title="Free" checked={form.pricing === "free"} onChange={() => set("pricing", "free")} />
          <Option name="pricing" title="Priced" checked={form.pricing === "venue"} onChange={() => set("pricing", "venue")}>The money goes to you, at the venue or online.</Option>
        </fieldset>
        {form.pricing === "venue" && <>
          <div className="cr-pair">
            <Field id="listing-price" label="Price per guest (₹)" error={errors.price}>
              <input {...describe("listing-price", false, errors.price)} type="number" inputMode="numeric" min={1} max={100000} value={form.price} onChange={(e) => set("price", e.target.value)} />
            </Field>
            <Field id="listing-includes" label="What's included (optional)" hint="Like chai and snacks." error={errors.includes}>
              <input {...describe("listing-includes", true, errors.includes)} value={form.includes} maxLength={300} autoComplete="off" onChange={(e) => set("includes", e.target.value)} />
            </Field>
          </div>
          <fieldset className="mf-group cr-options">
            <legend className="mf-field">How guests pay</legend>
            {locked && <p className="mf-hint">People have asked to join, so this stays as it is.</p>}
            {([
              ["venue", "At the venue", "Cash or UPI, in person. You can mark who's paid in Host studio."],
              ["online", "Full amount online", "Through Razorpay, within 24 hours of getting a place. Refunds are automatic."],
              ["deposit", "Half online, half at the venue", "Half through Razorpay to confirm, the rest to you in person."],
            ] as const).map(([value, title, hint]) => <Option key={value} id={value === form.payMode ? "listing-payMode" : undefined} name="payMode" title={title} checked={form.payMode === value} disabled={locked && form.payMode !== value} onChange={() => set("payMode", value)}>{hint}</Option>)}
            {errors.payMode && <p className="mf-error" role="alert">{errors.payMode}</p>}
          </fieldset>
          {form.payMode !== "venue" && <div className="cr-gateway"><GatewaySettings onStatus={(on) => { setGatewayConnected(on); if (on) clearError("payMode"); }} beforeLeaving={keepBeforeLeaving}
            intro="Guests pay into your own Razorpay account, plus a small payment fee they see at checkout. Unpaid places are released after 24 hours (sooner close to the gathering) and go to the waitlist." /></div>}
        </>}
        <Field id="listing-rules" label="House rules" hint="Whatever matters to you: be on time, shoes off, be kind to first-timers. Guests read these before they ask." error={errors.rules}>
          <textarea {...describe("listing-rules", true, errors.rules)} value={form.rules} maxLength={1000} rows={4} onChange={(e) => set("rules", e.target.value)} />
        </Field>
      </>}

      {section.key === "review" && <>
        {editing && <p className="ev-status" role="status">{toldAbout.length
          ? `When you save, everyone who has asked to join is told about the new ${named(toldAbout)}. Confirmed guests keep their place, or can give it up.`
          : "The date, time and place are the same, so guests won't get a message."}</p>}
        <div className="cr-review-card">{preview}</div>
        <div className="cr-review">
          <ReviewBlock step={0} onEdit={goTo} rows={[["Title", form.title], ["Category", form.category], ["Description", form.description]]} />
          <ReviewBlock step={1} onEdit={goTo} rows={[
            ["When", when], ["Where", [form.area, form.city].filter((part) => part.trim()).join(", ")],
            ...(form.meetingPoint ? [["Meeting point", form.meetingPoint] as Row] : []),
            ["Exact address", form.address, `Only confirmed guests, on the day${form.pin ? ", with a map pin" : ""}`],
          ]} />
          <ReviewBlock step={2} onEdit={goTo} rows={[
            ["Open to", [form.studentsOnly && "Students", form.womenOnly && "Women", form.minAge !== "0" && `${form.minAge} and over`].filter(Boolean).join(", ") || "Everyone"],
            ["Friends", form.friendsWelcome ? "Guests may bring one friend" : "One person per request"],
            ...form.questions.map((q, i) => [`Question ${i + 1}`, q.trim()] as Row),
          ]} />
          <ReviewBlock step={3} onEdit={goTo} rows={[
            ["Group size", `${form.capacity} including you`],
            ["Joining", form.joinMode === "open" ? "Anyone can join until it's full" : "You approve each guest"],
            ["Price", form.pricing === "free" ? "Free" : Number(form.price) > 0 ? `₹${Number(form.price).toLocaleString("en-IN")} a guest, ${{ venue: "paid at the venue", online: "paid online", deposit: "half online, half at the venue" }[form.payMode]}` : ""],
            ...(form.pricing === "venue" && form.includes ? [["Included", form.includes] as Row] : []),
            ["House rules", form.rules],
          ]} />
        </div>
      </>}

      <div className="cr-bar">
        {problem && <p className="mf-error" role="alert">{problem}</p>}
        {step > 0 && <button type="button" className="mf-btn mf-btn--quiet" onClick={() => goTo(step - 1)}>Back</button>}
        <button className="mf-btn" disabled={busy} aria-busy={busy || checking || undefined}>
          {step < last ? "Continue" : editing ? busy ? "Saving" : "Save changes" : busy ? "Publishing" : "Publish gathering"}</button>
      </div>
    </form>

    <aside className="cr-preview" aria-label="Preview"><p>How people will see it</p>{preview}</aside>
  </div>;
}

/** "Mira Kulkarni" → "Mira K.", as listings show hosts. */
function firstAndInitial(name: string) {
  const parts = name.trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.` : parts[0];
}

function Option({ title, children, ...input }: { title: string; children?: React.ReactNode } & React.InputHTMLAttributes<HTMLInputElement>) {
  return <label><input type="radio" {...input} /><span><strong>{title}</strong>{children && <span className="mf-hint">{children}</span>}</span></label>;
}

type Row = [label: string, value: string, note?: string];
function ReviewBlock({ step, rows, onEdit }: { step: number; rows: Row[]; onEdit: (step: number) => void }) {
  const { label } = SECTIONS[step];
  return <section>
    <header><h2>{label}</h2><button type="button" className="live-link-button" onClick={() => onEdit(step)} aria-label={`Edit ${label.toLowerCase()}`}>Edit</button></header>
    <dl>{rows.map(([name, value, note]) => <div key={name}><dt>{name}</dt><dd>{value.trim() ? value : <span className="mf-error">Not filled in yet</span>}{note && <span className="mf-hint">{note}</span>}</dd></div>)}</dl>
  </section>;
}

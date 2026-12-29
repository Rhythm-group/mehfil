import type { Event } from "@/types/domain";
import type { Point } from "@/types/location";
import { MOST_PEOPLE } from "@/lib/event-validation";
import { browseCategory } from "@/lib/live-categories";

/** Everything the host fills in on the create form. Also the shape saved as a draft. */
export type ListingForm = {
  title: string;
  category: string;
  description: string;
  photo: string;
  date: string;
  time: string;
  end: string;
  city: string;
  area: string;
  meetingPoint: string;
  address: string;
  /** Optional map pin for the venue. Private like the address. */
  pin: Point | null;
  minAge: "0" | "18" | "21";
  studentsOnly: boolean;
  womenOnly: boolean;
  /** Guests may bring one friend, who joins with their own account. */
  friendsWelcome: boolean;
  questions: string[];
  capacity: string;
  joinMode: "approval" | "open";
  /** "venue" means priced (the name predates online payments; drafts keep it). */
  pricing: "free" | "venue";
  price: string;
  /** For a priced gathering: how guests pay. */
  payMode: "venue" | "online" | "deposit";
  includes: string;
  rules: string;
};

/** The steps of the create form. `label` names the step in the list, `title` heads its page. */
export const SECTIONS = [
  { key: "basics", label: "The plan", title: "What's the plan?" },
  { key: "schedule", label: "When and where", title: "When and where?" },
  { key: "eligibility", label: "Who can join", title: "Who can join?" },
  { key: "guests", label: "Group and price", title: "How many, and how much?" },
  { key: "review", label: "Check it", title: "Look it over" },
] as const;
export type SectionKey = (typeof SECTIONS)[number]["key"];
export type FieldErrors = Partial<Record<keyof ListingForm | `question${number}`, string>>;

export const emptyListing: ListingForm = {
  title: "", category: "", description: "", photo: "",
  date: "", time: "", end: "", city: "", area: "", meetingPoint: "", address: "", pin: null,
  minAge: "0", studentsOnly: false, womenOnly: false, friendsWelcome: false, questions: [],
  capacity: "8", joinMode: "approval", pricing: "free", price: "", payMode: "venue", includes: "", rules: "",
};

/** Restores a saved draft, tolerating older or partial drafts. */
export function listingFromDraft(data: Partial<ListingForm>): ListingForm {
  return { ...emptyListing, ...data, payMode: ["venue", "online", "deposit"].includes(data.payMode as string) ? data.payMode! : "venue", questions: Array.isArray(data.questions) ? data.questions.slice(0, 3) : [], pin: validPin(data.pin) };
}

/** A pin with real coordinates, or null. */
export function validPin(pin: unknown): Point | null {
  const p = pin as Point | null | undefined;
  return p && Number.isFinite(p.latitude) && Number.isFinite(p.longitude) && Math.abs(p.latitude) <= 90 && Math.abs(p.longitude) <= 180
    ? { latitude: Number(p.latitude.toFixed(6)), longitude: Number(p.longitude.toFixed(6)) }
    : null;
}

/** "Host again": copy a past gathering's details, leaving the date and time empty. */
export function listingFromEvent(event: Event): ListingForm {
  return {
    ...emptyListing,
    title: event.title, category: browseCategory(event.category), description: event.description, photo: event.photo || "",
    city: event.city || "", area: event.area, meetingPoint: event.meetingPoint || "",
    address: event.address.startsWith("Exact address is shared") ? "" : event.address,
    pin: validPin(event.venuePoint),
    minAge: String(event.conditions?.minAge || 0) as ListingForm["minAge"],
    studentsOnly: Boolean(event.conditions?.studentsOnly), womenOnly: Boolean(event.conditions?.womenOnly),
    friendsWelcome: Boolean(event.conditions?.friendsWelcome),
    questions: event.questions || [], capacity: String(event.capacity), joinMode: event.joinMode || "approval",
    pricing: event.priceInr ? "venue" : "free", price: event.priceInr ? String(event.priceInr) : "",
    payMode: event.paymentMode || "venue",
    includes: event.includes || "", rules: event.rules,
  };
}

/** Editing a published gathering: everything as it is now, including its date and time. */
export function listingForEdit(event: Event): ListingForm {
  return { ...listingFromEvent(event), date: event.date, time: event.time, end: event.end };
}

/** What confirmed guests will be told about if this edit is saved. */
export function majorChanges(before: ListingForm, after: ListingForm) {
  const changed: Array<"when" | "where"> = [];
  if (before.date !== after.date || before.time !== after.time || before.end !== after.end) changed.push("when");
  if (before.city.trim() !== after.city.trim() || before.area.trim() !== after.area.trim() || before.address.trim() !== after.address.trim()
    || JSON.stringify(before.pin) !== JSON.stringify(after.pin)) changed.push("where");
  return changed;
}

/** Field-level checks for one section; mirrors the server's validation so errors appear next to the field. */
export function validateSection(form: ListingForm, section: SectionKey, today: string, nowTime = ""): FieldErrors {
  const errors: FieldErrors = {};
  const need = (key: keyof ListingForm, label: string) => { if (!String(form[key]).trim()) errors[key] = `Add ${label}.`; };
  if (section === "basics") {
    need("title", "a title");
    if (form.title.length > 90) errors.title = "Keep the title within 90 characters.";
    if (!form.category) errors.category = "Choose the closest one.";
    need("description", "a description");
    if (form.description.length > 1200) errors.description = "Keep the description within 1,200 characters.";
  }
  if (section === "schedule") {
    need("date", "a date");
    if (form.date && form.date < today) errors.date = "Choose today or a later date.";
    need("time", "a start time");
    if (form.time && form.date === today && form.time <= nowTime) errors.time = "That time has already passed today.";
    need("end", "an end time");
    if (form.time && form.end && form.end <= form.time) errors.end = "This has to be after the start time. Gatherings finish the same day, by 11:59 pm.";
    need("city", "a city");
    need("area", "a neighbourhood");
    need("address", "the exact address");
    if (form.meetingPoint.length > 120) errors.meetingPoint = "Keep the meeting point within 120 characters.";
  }
  if (section === "eligibility") {
    form.questions.forEach((q, i) => {
      if (q.trim().length < 3) errors[`question${i}`] = "Write the question (at least 3 characters), or remove it.";
      else if (q.length > 200) errors[`question${i}`] = "Keep questions within 200 characters.";
    });
  }
  if (section === "guests") {
    const capacity = Number(form.capacity);
    if (!Number.isInteger(capacity) || capacity < 2 || capacity > MOST_PEOPLE) errors.capacity = capacity > MOST_PEOPLE ? "That's a very big number. Check the zeros." : "Enter a whole number, 2 or more.";
    if (form.pricing === "venue") {
      const price = Number(form.price);
      if (!Number.isInteger(price) || price < 1 || price > 100000) errors.price = "Enter a whole-rupee price from ₹1 to ₹1,00,000.";
    }
    if (form.includes.length > 300) errors.includes = "Keep this within 300 characters.";
    need("rules", "house rules");
  }
  return errors;
}

export function toEventPayload(form: ListingForm, userId: string) {
  return {
    title: form.title.trim(), category: form.category, description: form.description.trim(),
    photo: form.photo || undefined,
    date: form.date, time: form.time, end: form.end,
    city: form.city.trim(), area: form.area.trim(), meetingPoint: form.meetingPoint.trim() || undefined, address: form.address.trim(),
    venuePoint: validPin(form.pin) || undefined,
    conditions: { minAge: Number(form.minAge), studentsOnly: form.studentsOnly, womenOnly: form.womenOnly, friendsWelcome: form.friendsWelcome },
    questions: form.questions.map((q) => q.trim()).filter(Boolean),
    capacity: Number(form.capacity), joinMode: form.joinMode,
    priceInr: form.pricing === "venue" ? Number(form.price) : 0,
    paymentMode: form.pricing === "venue" ? form.payMode : undefined,
    includes: form.pricing === "venue" && form.includes.trim() ? form.includes.trim() : undefined,
    rules: form.rules.trim(),
    host: userId, id: "server-generated", color: "orange",
    symbol: form.category === "Music" ? "record" : form.category === "Outdoors" ? "sun" : "dice",
    adultsOnly: form.minAge !== "0",
  };
}

export function priceText(priceInr?: number, mode?: "venue" | "online" | "deposit") {
  if (!priceInr) return "Free";
  const price = `₹${priceInr.toLocaleString("en-IN")}`;
  return mode === "online" ? `${price} · pay online` : mode === "deposit" ? `${price} · half online, half at the venue` : `${price} · pay at the venue`;
}

/** "2 hours", "1 hour 30 min", or nothing until both times make sense. */
export function lengthText(time: string, end: string) {
  if (!time || !end || end <= time) return "";
  const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
  const total = minutes(end) - minutes(time);
  const hours = Math.floor(total / 60);
  return [hours && `${hours} ${hours === 1 ? "hour" : "hours"}`, total % 60 && `${total % 60} min`].filter(Boolean).join(" ");
}

/**
 * The server's reasons for refusing a listing, in our words, with the step and field to go back to.
 * The form checks nearly all of this first; these are for what changed meanwhile.
 */
export function publishProblem(message: string): { step?: SectionKey; field?: keyof ListingForm; text: string } {
  if (/upcoming event time/i.test(message)) return { step: "schedule", field: "time", text: "That time has already passed. Pick a later one." };
  if (/supported city/i.test(message)) return { step: "schedule", field: "city", text: "Choose a city from the list." };
  if (/razorpay/i.test(message)) return { step: "guests", field: "payMode", text: "Connect Razorpay to take payments online, or choose At the venue." };
  if (/places can't go below/i.test(message)) return { step: "guests", field: "capacity", text: "More people have a place now than this group size allows." };
  if (/price can't go up/i.test(message)) return { step: "guests", field: "price", text: "The price can't go up once people have asked to join." };
  if (/how guests pay can't change/i.test(message)) return { step: "guests", field: "payMode", text: "How guests pay can't change once people have asked to join." };
  if (/who can join can't|questions can't/i.test(message)) return { step: "eligibility", text: "Someone asked to join while you were editing, so who can join and the questions have to stay as they were." };
  if (/cover photo/i.test(message)) return { step: "basics", field: "photo", text: "That photo can't be used. Add it again." };
  if (/event is closed|event not found|only the host/i.test(message)) return { text: "This gathering has started or been cancelled, so it can't be changed any more." };
  if (/before hosting/i.test(message)) return { text: "Finish your profile first: we need your name, email and date of birth. What you've written here is kept." };
  if (/published a lot/i.test(message)) return { text: "You've published a lot of gatherings today. Try this one again tomorrow." };
  return { text: "" };
}

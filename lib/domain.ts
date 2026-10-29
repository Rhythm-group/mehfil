import { JoinConditions, JoinAnswers, checkConditions } from "./conditions";
import { puneGatherings } from "./pune-gatherings";
import { findCity } from "./cities";
export type Event = {
  id: string;
  title: string;
  category: string;
  area: string;
  city?: string;
  publicPoint?: { latitude: number; longitude: number };
  photo?: string;
  date: string;
  time: string;
  end: string;
  capacity: number;
  host: string;
  description: string;
  rules: string;
  address: string;
  color: string;
  symbol: string;
  adultsOnly?: boolean;
  conditions?: JoinConditions;
  joinMode?: "open" | "approval";
  priceInr?: number;
  includes?: string;
};
export type Request = {
  id: string;
  eventId: string;
  user: string;
  note: string;
  status: "pending" | "approved" | "declined" | "removed" | "cancelled";
  token: string;
  checkedIn: boolean;
  paymentStatus?: "pay-at-venue";
};
export type Message = {
  id: string;
  eventId: string;
  user: string;
  text: string;
};
export type Review = {
  eventId: string;
  from: string;
  to: string;
  rating: number;
  tags: string[];
};
export type State = {
  events: Event[];
  requests: Request[];
  messages: Message[];
  reviews: Review[];
  reports: { eventId: string; user: string; reason: string }[];
};
const MAX_EVENTS = 200;
const MAX_REQUESTS = 2000;
const MAX_MESSAGES = 5000;
export const demoNow = "2026-10-29";
export const seed: State = {
  events: [
    {
      id: "sunday-table",
      title: "One more round?",
      category: "Board games",
      area: "Indiranagar",
      city: "Bengaluru",
      date: "2026-11-01",
      time: "16:00",
      end: "19:00",
      capacity: 8,
      host: "Mira",
      description:
        "An easy Sunday around the table. A little Catan, a few quick games, and plenty of time to get to know each other. New to board games? You are in good company.",
      rules:
        "Alcohol-free. No entry fee or contributions. Ask before taking photos. Respect the home and each other. Wrap up by 7 pm.",
      address: "12 Maple Lane, Indiranagar, Bengaluru",
      color: "orange",
      symbol: "dice",
    },
    {
      id: "listening-room",
      priceInr: 250,
      includes: "Shared listening space and light refreshments",
      adultsOnly: true,
      title: "Bring a song. Stay a while.",
      category: "Music",
      area: "Bandra",
      city: "Mumbai",
      date: "2026-11-07",
      time: "17:00",
      end: "20:00",
      capacity: 10,
      host: "Arjun",
      description:
        "A quiet listening room for your favourite records. Bring one song and the story behind it. No performances, no pressure.",
      rules:
        "Alcohol-free. Host collects Rs 250 at the venue. Keep volume neighbour-friendly. No photos without consent.",
      address: "8 Garden Road, Bandra, Mumbai",
      color: "blue",
      symbol: "record",
    },
    {
      id: "coffee-walk",
      title: "Coffee, then nowhere in particular.",
      category: "Outdoors",
      area: "Banjara Hills",
      city: "Hyderabad",
      date: "2026-11-08",
      time: "08:00",
      end: "10:00",
      capacity: 6,
      host: "Neha",
      description:
        "Meet for a relaxed morning walk, with a coffee stop along the way. Come solo, leave knowing a few more people in your city.",
      rules:
        "Alcohol-free. Free event; no purchases required. Stay with the group and respect public spaces.",
      address: "Park entrance, Banjara Hills, Hyderabad",
      color: "green",
      symbol: "sun",
    },
    ...puneGatherings.map(({ point, joined, ...event }) => ({
      ...event,
      city: "Pune",
      publicPoint: point,
      rules:
        (event.priceInr
          ? `Alcohol-free. Host collects Rs ${event.priceInr} at the venue. `
          : "Free and alcohol-free. ") +
        "Respect neighbours. Ask before photos.",
      address: `${event.area}, Pune. Neighbourhood meeting point shared in the room.`,
    })),
  ],
  requests: [
    {
      id: "sample-r",
      eventId: "sunday-table",
      user: "Dev",
      note: "New to the city. Happy to learn any game!",
      status: "pending",
      token: "sample-dev-token",
      checkedIn: false,
    },
    ...puneGatherings.flatMap((event) =>
      Array.from({ length: event.joined }, (_, i) => ({
        id: `${event.id}-guest-${i}`,
        eventId: event.id,
        user: `pune-guest-${i}`,
        note: "",
        status: "approved" as const,
        token: `${event.id}-entry-${i}`,
        checkedIn: false,
      })),
    ),
  ],
  messages: [
    ...puneGatherings.map((event) => ({
      id: `${event.id}-welcome`,
      eventId: event.id,
      user: event.host,
      text: "Hello! Say hi and share what you are hoping to do. We will settle the meeting point here.",
    })),
    {
      id: "welcome",
      eventId: "sunday-table",
      user: "Mira",
      text: "Welcome to the table! Tell us your favourite game. Beginners are very welcome.",
    },
  ],
  reviews: [],
  reports: [],
};
export const approvedCount = (s: State, id: string) =>
  s.requests.filter((r) => r.eventId === id && r.status === "approved").length;
export function applyRequest(
  s: State,
  eventId: string,
  user: string,
  note: string,
  id: string,
  token: string,
  answers: JoinAnswers = {},
): State {
  const event = s.events.find((e) => e.id === eventId);
  if (!event) throw Error("Event not found.");
  checkConditions(event, answers);
  if (event.host === user)
    throw Error("Hosts cannot apply to their own event.");
  if (approvedCount(s, eventId) >= event.capacity)
    throw Error("This gathering is full.");
  if (
    s.requests.some(
      (r) =>
        r.eventId === eventId && r.user === user && r.status !== "cancelled",
    )
  )
    throw Error("You already requested this gathering.");
  if (!note.trim() || note.length > 1000)
    throw Error(
      "Keep your introduction and joining answers within 1000 characters.",
    );
  return {
    ...s,
    requests: [
      ...s.requests.filter(
        (r) =>
          !(
            r.eventId === eventId &&
            r.user === user &&
            r.status === "cancelled"
          ),
      ),
      {
        id,
        eventId,
        user,
        note: note.trim(),
        status: event.joinMode === "open" ? "approved" : "pending",
        token,
        checkedIn: false,
        ...(event.priceInr ? { paymentStatus: "pay-at-venue" as const } : {}),
      },
    ],
  };
}
export function cancelRequest(s: State, id: string, user: string): State {
  const r = s.requests.find((r) => r.id === id);
  if (!r || r.user !== user)
    throw Error("Only the guest can cancel their request.");
  if (!["pending", "approved"].includes(r.status))
    throw Error("This request is already closed.");
  if (r.checkedIn)
    throw Error("You have already checked in. Contact the host in the room.");
  return {
    ...s,
    requests: s.requests.map((a) =>
      a.id === id ? { ...a, status: "cancelled", token: "" } : a,
    ),
  };
}
export function decide(
  s: State,
  id: string,
  host: string,
  status: "approved" | "declined" | "removed",
): State {
  const r = s.requests.find((r) => r.id === id);
  if (!r) throw Error("Request not found.");
  const e = s.events.find((e) => e.id === r.eventId);
  if (!e) throw Error("Event not found.");
  if (e.host !== host) throw Error("Only the host can review requests.");
  if (status === "declined" && r.status !== "pending")
    throw Error("Only pending requests can be declined.");
  if (status === "removed" && r.status !== "approved")
    throw Error("Only approved guests can be removed.");
  if (status === "approved" && r.status !== "pending")
    throw Error("Only pending requests can be approved.");
  if (status === "approved" && approvedCount(s, e.id) >= e.capacity)
    throw Error("This gathering is full.");
  return {
    ...s,
    requests: s.requests.map((a) => (a.id === id ? { ...a, status } : a)),
  };
}
export function roomAccess(s: State, eventId: string, user: string) {
  return (
    s.events.some((e) => e.id === eventId && e.host === user) ||
    s.requests.some(
      (r) =>
        r.eventId === eventId && r.user === user && r.status === "approved",
    )
  );
}
export function checkIn(
  s: State,
  token: string,
  eventId: string,
  host: string,
): State {
  const e = s.events.find((e) => e.id === eventId);
  if (!e || e.host !== host) throw Error("Only the host can check guests in.");
  const r = s.requests.find((r) => r.token === token && r.eventId === eventId);
  if (!r || r.status !== "approved")
    throw Error("Pass is invalid or access was removed.");
  if (r.checkedIn) throw Error("This pass has already been checked in.");
  return {
    ...s,
    requests: s.requests.map((a) =>
      a.id === r.id ? { ...a, checkedIn: true } : a,
    ),
  };
}
export function addReview(s: State, review: Review): State {
  if (review.tags.some((t) => !reviewTags.includes(t)))
    throw Error("Choose a supported feedback tag.");
  const r = s.requests.find(
    (r) =>
      r.eventId === review.eventId && r.checkedIn && r.status === "approved",
  );
  const e = s.events.find((e) => e.id === review.eventId);
  const pair = s.requests.find(
    (r) =>
      r.eventId === review.eventId &&
      r.checkedIn &&
      r.status === "approved" &&
      ((review.from === e?.host && review.to === r.user) ||
        (review.to === e?.host && review.from === r.user)),
  );
  if (!r || !e || !pair)
    throw Error("Reviews need a checked-in host and guest pair.");
  if (
    !Number.isInteger(review.rating) ||
    review.rating < 1 ||
    review.rating > 5
  )
    throw Error("Choose 1 to 5 stars.");
  if (
    s.reviews.some(
      (r) =>
        r.eventId === review.eventId &&
        r.from === review.from &&
        r.to === review.to,
    )
  )
    throw Error("Your review is already submitted.");
  return { ...s, reviews: [...s.reviews, review] };
}

export function reputation(s: State, user: string) {
  const visible = s.reviews.filter(
    (review) =>
      review.to === user &&
      s.reviews.some(
        (other) =>
          other.eventId === review.eventId &&
          other.from === user &&
          other.to === review.from,
      ),
  );
  return {
    count: visible.length,
    average: visible.length
      ? (
          visible.reduce((total, review) => total + review.rating, 0) /
          visible.length
        ).toFixed(1)
      : null,
    tags: [...new Set(visible.flatMap((review) => review.tags))],
  };
}

export const reviewTags = [
  "Welcoming",
  "Respectful",
  "Punctual",
  "Great conversation",
];
export function validateEvent(e: Event) {
  if (
    e.priceInr !== undefined &&
    (!Number.isInteger(e.priceInr) || e.priceInr < 0 || e.priceInr > 100000)
  )
    throw Error("Enter a whole-rupee price from 0 to 100000.");
  if (
    e.includes !== undefined &&
    (typeof e.includes !== "string" || e.includes.length > 300)
  )
    throw Error("Keep what's included within 300 characters.");
  if (
    e.photo !== undefined &&
    (typeof e.photo !== "string" ||
      !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(e.photo) ||
      e.photo.length > 360000)
  )
    throw Error("Choose a valid compressed photo.");
  if (e.adultsOnly !== undefined && typeof e.adultsOnly !== "boolean")
    throw Error("Invalid age restriction.");
  if (
    e.publicPoint &&
    (!Number.isFinite(e.publicPoint.latitude) ||
      !Number.isFinite(e.publicPoint.longitude) ||
      Math.abs(e.publicPoint.latitude) > 90 ||
      Math.abs(e.publicPoint.longitude) > 180)
  )
    throw Error("Invalid public area coordinates.");
  if (e.joinMode !== undefined && !["open", "approval"].includes(e.joinMode))
    throw Error("Invalid joining mode.");
  if (e.conditions) {
    const c = e.conditions;
    if (
      ![undefined, 0, 18, 21].includes(c.minAge) ||
      [c.studentsOnly, c.womenOnly, c.profileRequired, c.friendsWelcome].some(
        (v) => v !== undefined && typeof v !== "boolean",
      ) ||
      (c.note !== undefined &&
        (typeof c.note !== "string" || c.note.length > 500))
    )
      throw Error("Invalid joining conditions.");
  }
  const strings = [
    e.id,
    e.title,
    e.category,
    e.area,
    e.date,
    e.time,
    e.end,
    e.host,
    e.description,
    e.rules,
    e.address,
    e.symbol,
    e.color,
  ];
  if (
    e.city !== undefined &&
    (typeof e.city !== "string" || !e.city.trim() || e.city.length > 80)
  )
    throw Error("Enter a city, up to 80 characters.");
  if (strings.some((v) => typeof v !== "string" || !v.trim()))
    throw Error("Complete every event field.");
  if (
    e.title.length > 90 ||
    e.area.length > 60 ||
    e.description.length > 1200 ||
    e.rules.length > 1000 ||
    e.address.length > 200
  )
    throw Error("An event field is too long.");
  if (
    ![
      "Board games",
      "Music",
      "Outdoors",
      "Study & coding",
      "Sports",
      "Chess",
    ].includes(e.category)
  )
    throw Error("Choose a supported category.");
  if (!Number.isInteger(e.capacity) || e.capacity < 2 || e.capacity > 20)
    throw Error("Capacity must be between 2 and 20.");
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(e.date) ||
    !Number.isFinite(Date.parse(e.date + "T00:00:00Z")) ||
    new Date(e.date + "T00:00:00Z").toISOString().slice(0, 10) !== e.date
  )
    throw Error("Choose a valid date.");
  if (
    ![e.time, e.end].every((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)) ||
    e.end <= e.time
  )
    throw Error("End time must be after start time on the same day.");
}
export function createEvent(s: State, e: Event): State {
  validateEvent(e);
  if (!e.city || !findCity(e.city))
    throw Error("Select an Indian city from the list.");
  if (e.date < demoNow) throw Error("Choose an upcoming date.");
  if (s.events.some((a) => a.id === e.id)) throw Error("Event already exists.");
  if (s.events.length >= MAX_EVENTS)
    throw Error(
      `This browser has reached its limit of ${MAX_EVENTS} gatherings. Your draft is kept.`,
    );
  return { ...s, events: [...s.events, e] };
}
export function validateActivitySize(s: State): void {
  if (
    s.events.length > MAX_EVENTS ||
    s.requests.length > MAX_REQUESTS ||
    s.messages.length > MAX_MESSAGES ||
    s.reviews.length > 4000 ||
    s.reports.length > 1000
  )
    throw Error(
      "Saved activity is too large. Your latest change was not saved.",
    );
}
// shortcut: local persistence only; replace with a server-validated schema before real users.
export function parseState(text: string): State {
  const s: State = JSON.parse(text);
  if (
    !s ||
    ![s.events, s.requests, s.messages, s.reviews, s.reports].every(
      Array.isArray,
    ) ||
    !s.events.length
  )
    throw Error("Invalid saved activity.");
  validateActivitySize(s);
  s.events = s.events.map((event) =>
    !event.city && seed.events.some((item) => item.id === event.id)
      ? { ...event, city: "Bengaluru" }
      : event,
  );
  s.events = s.events.map((event) => {
    const preset = seed.events.find((e) => e.id === event.id);
    return {
      ...event,
      ...(preset?.joinMode && event.joinMode === undefined
        ? { joinMode: preset.joinMode }
        : {}),
      ...(preset?.priceInr && event.priceInr === undefined
        ? {
            priceInr: preset.priceInr,
            includes: preset.includes,
            rules: preset.rules,
          }
        : {}),
    };
  });
  s.events.forEach(validateEvent);
  const ids = new Set(s.events.map((e) => e.id));
  if (ids.size !== s.events.length) throw Error("Duplicate events.");
  const textField = (v: unknown, max = 1000) =>
    typeof v === "string" && v.length <= max;
  if (
    s.requests.some(
      (r) =>
        !r ||
        !ids.has(r.eventId) ||
        !textField(r.id) ||
        !textField(r.user) ||
        !textField(r.note, 1000) ||
        !textField(r.token) ||
        !["pending", "approved", "declined", "removed", "cancelled"].includes(
          r.status,
        ) ||
        typeof r.checkedIn !== "boolean" ||
        (r.paymentStatus !== undefined && r.paymentStatus !== "pay-at-venue"),
    )
  )
    throw Error("Invalid saved requests.");
  if (
    s.requests.some(
      (r) =>
        !r.id.trim() ||
        !r.user.trim() ||
        (r.status !== "cancelled" && !r.token.trim()),
    ) ||
    new Set(s.requests.map((r) => r.id)).size !== s.requests.length ||
    new Set(s.requests.map((r) => JSON.stringify([r.eventId, r.user]))).size !==
      s.requests.length ||
    new Set(s.requests.filter((r) => r.token).map((r) => r.token)).size !==
      s.requests.filter((r) => r.token).length
  )
    throw Error("Ambiguous saved requests.");
  if (
    s.messages.some(
      (m) =>
        !m ||
        !ids.has(m.eventId) ||
        ![m.id, m.user, m.text].every((v) => textField(v)),
    )
  )
    throw Error("Invalid saved messages.");
  if (
    s.reviews.some(
      (r) =>
        !r ||
        !ids.has(r.eventId) ||
        ![r.from, r.to].every((v) => textField(v)) ||
        !Number.isInteger(r.rating) ||
        r.rating < 1 ||
        r.rating > 5 ||
        !Array.isArray(r.tags) ||
        r.tags.some((t) => !reviewTags.includes(t)),
    )
  )
    throw Error("Invalid saved reviews.");
  if (
    s.reports.some(
      (r) =>
        !r ||
        !ids.has(r.eventId) ||
        ![r.user, r.reason].every((v) => textField(v)),
    )
  )
    throw Error("Invalid saved reports.");
  const missing = seed.events.filter(
    (event) =>
      puneGatherings.some((p) => p.id === event.id) &&
      !s.events.some((e) => e.id === event.id),
  );
  for (const event of missing) {
    const requests = seed.requests.filter((r) => r.eventId === event.id);
    const messages = seed.messages.filter((m) => m.eventId === event.id);
    if (
      s.events.length >= MAX_EVENTS ||
      s.requests.length + requests.length > MAX_REQUESTS ||
      s.messages.length + messages.length > MAX_MESSAGES
    )
      continue;
    s.events.push(structuredClone(event));
    s.requests.push(...structuredClone(requests));
    s.messages.push(...structuredClone(messages));
  }
  return s;
}

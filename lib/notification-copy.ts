import { dateLabel, timeLabel } from "@/lib/formatters";
import type { View } from "@/components/live/routes";

/** Which email setting covers a notice. "updates" are decisions about your own requests and gatherings. */
export type EmailCategory = "updates" | "reminders" | "hostAlerts" | "followedHosts";
export type EmailPrefs = Record<EmailCategory, boolean>;
export const DEFAULT_EMAIL_PREFS: EmailPrefs = { updates: true, reminders: true, hostAlerts: true, followedHosts: true };

/** Stored settings over the defaults, so a setting added later starts switched on. */
export function prefsOf(row: { email_prefs?: Partial<EmailPrefs> | null }): EmailPrefs {
  return { ...DEFAULT_EMAIL_PREFS, ...(row.email_prefs || {}) };
}

export const CATEGORY_LABELS: Record<EmailCategory, string> = {
  updates: "updates on your requests and gatherings",
  reminders: "reminders before a gathering and feedback requests after",
  hostAlerts: "host alerts: new requests, cancellations and summaries",
  followedHosts: "new gatherings from hosts you follow",
};

export type NoticeData = {
  eventTitle?: string; eventDate?: string; eventTime?: string; area?: string; city?: string;
  count?: number; guestName?: string; confirmed?: number; pending?: number; hostName?: string;
  /** +1: the friend's first name, or the first name of the guest who invited them. */
  friendName?: string; inviterName?: string;
  /** A host's edit: which of "when" and "where" changed, and what they were before. */
  changed?: Array<"when" | "where">; previousDate?: string; previousTime?: string; previousArea?: string; previousCity?: string;
};

type NoticeCopy = {
  title: string;
  body: string;
  /** The screen the notice opens, and the button that leads there. */
  view: View;
  cta: string;
  category: EmailCategory;
  /** Show the date, time and place below the message. */
  showDetails: boolean;
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Wording for every notice, shared by the in-app bell and emails. */
export function noticeCopy(kind: string, data: NoticeData): NoticeCopy {
  const t = data.eventTitle || "your gathering";
  const when = data.eventDate && data.eventTime ? `${dateLabel(data.eventDate)} at ${timeLabel(data.eventTime)} IST` : "";
  const where = [data.area, data.city].filter(Boolean).join(", ");
  const base = { view: "event" as View, cta: "View gathering", category: "updates" as EmailCategory, showDetails: true };
  switch (kind) {
    case "request_received":
      return { ...base, title: `Request sent: ${t}`, body: "The host will review your request. We'll let you know when they decide." };
    case "approved":
      return { ...base, title: `You're in: ${t}`, body: "Your place is confirmed. Your entry pass and the group chat are ready in Mehfil." };
    case "promoted":
      return { ...base, title: `A place opened up. You're in: ${t}`, body: "You moved up from the waitlist and your place is confirmed. Your entry pass and the group chat are ready." };
    case "waitlist_review":
      return { ...base, title: `A place opened up at ${t}`, body: "You moved up from the waitlist. Your request is now with the host to review." };
    case "waitlisted":
      return { ...base, title: `You're on the waitlist for ${t}`, body: "It's full right now. If a place opens, you move up automatically and we'll let you know." };
    case "declined":
      return { ...base, view: "discover", cta: "Find another gathering", showDetails: false, title: `Your request for ${t} wasn't accepted`, body: "The host couldn't fit everyone this time. There are other gatherings coming up." };
    case "removed":
      return { ...base, showDetails: false, title: `You're no longer on the guest list for ${t}`, body: "The host removed your place. If you think this is a mistake, you can report a concern from the gathering page." };
    case "cancelled":
      return { ...base, view: "discover", cta: "Find another gathering", title: `${t} has been cancelled`, body: "The host cancelled this gathering. Sorry about that." };
    case "reminder_eve":
      return { ...base, category: "reminders", title: `Tomorrow: ${t}`, body: `${when ? `${when}${where ? ` in ${where}` : ""}. ` : ""}The exact address appears in Mehfil on the day.`, showDetails: false };
    case "reminder_day":
      return { ...base, view: "pass", cta: "Open entry pass", category: "reminders", title: `Today: ${t}`, body: "The address and your entry pass are now in Mehfil. Show the pass at the door." };
    case "feedback":
      return { ...base, view: "reviews", cta: "Leave feedback", category: "reminders", showDetails: false, title: `How was ${t}?`, body: "Rate your host. It takes a minute and helps others decide." };
    case "host_new_request": {
      const n = data.count || 1;
      return { ...base, view: "host", cta: "Review requests", category: "hostAlerts", title: `${n === 1 ? "New request" : plural(n, "new request", "new requests")} for ${t}`, body: "Review them in Host studio. Guests hear back as soon as you decide." };
    }
    case "host_guest_cancelled":
      return { ...base, view: "host", cta: "Open Host studio", category: "hostAlerts", title: `${data.guestName || "A guest"} can't make it to ${t}`, body: "A place is open again. Anyone on the waitlist moves up automatically." };
    case "host_full":
      return { ...base, view: "host", cta: "Open Host studio", category: "hostAlerts", title: `${t} is full`, body: "Every place is taken. New requests will join the waitlist." };
    case "host_summary": {
      const pending = data.pending ? `, ${plural(data.pending, "request", "requests")} waiting for you` : "";
      return { ...base, view: "host", cta: "Open Host studio", category: "hostAlerts", title: `Tomorrow you're hosting ${t}`, body: `${plural(data.confirmed || 0, "guest", "guests")} confirmed${pending}. Use door check-in to scan passes as people arrive.` };
    }
    case "gathering_changed": {
      const changes = [
        data.changed?.includes("when") && when && `It's now on ${when}${data.previousDate && data.previousTime ? ` (was ${dateLabel(data.previousDate)} at ${timeLabel(data.previousTime)})` : ""}.`,
        data.changed?.includes("where") && `It's now in ${where || "a new place"}${data.previousArea ? ` (was ${[data.previousArea, data.previousCity].filter(Boolean).join(", ")})` : ""}. The exact address appears in Mehfil on the day.`,
      ].filter(Boolean).join(" ");
      return { ...base, showDetails: false, title: `${t} has changed`, body: `${changes} Your place is kept. If it no longer works for you, you can give it up from the gathering page.` };
    }
    case "friend_claimed":
      return { ...base, title: `${data.friendName || "Your friend"} accepted your +1 for ${t}`, body: "They have their own place with you, and their own entry pass once you're confirmed." };
    case "friend_pending":
      return { ...base, title: `You're ${data.inviterName ? `${data.inviterName}'s` : "a friend's"} +1 for ${t}`, body: `The host is reviewing ${data.inviterName || "your friend"}'s request. You'll both hear as soon as they decide.` };
    case "companion_cancelled":
      return { ...base, view: "discover", cta: "Find another gathering", title: `Your +1 place at ${t} has ended`, body: `${data.inviterName || "The friend who invited you"} can no longer go, so your place went with theirs. You can ask for a place yourself if there's room.` };
    case "host_new_gathering":
      return { ...base, category: "followedHosts", title: `${data.hostName || "A host you follow"} is hosting: ${t}`, body: "Places at small gatherings go quickly. Have a look and ask to join if it suits you." };
    case "host_feedback":
      return { ...base, view: "reviews", cta: "Rate your guests", category: "hostAlerts", showDetails: false, title: `How did ${t} go?`, body: "Rate the guests who came. It helps every host on Mehfil." };
    default:
      return { ...base, title: t, body: "There's an update about this gathering." };
  }
}

/** "Thu, 31 Dec · 6 pm IST · Kothrud, Pune" for the details line. */
export function noticeDetails(data: NoticeData) {
  return [data.eventDate && dateLabel(data.eventDate), data.eventTime && `${timeLabel(data.eventTime)} IST`, [data.area, data.city].filter(Boolean).join(", ")]
    .filter(Boolean).join(" · ");
}

import { dateLabel, momentLabel, timeLabel } from "@/lib/formatters";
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
  /** Paying the host by UPI: rupees owed, the deadline, and how it stands. */
  amount?: number; dueAt?: string | null; payAtVenue?: boolean; refundDue?: boolean;
  /** Last 4 digits of the guest's UPI reference, for the host (older direct-UPI notices). */
  paymentRef?: string;
  /** Online payments: half now (deposit), and what's left to pay at the venue. */
  deposit?: boolean; restAtVenue?: number | null;
  /** The guest paid just after their place was released and it had gone. */
  latePayment?: boolean;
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
const rupees = (n?: number) => `₹${(n || 0).toLocaleString("en-IN")}`;

/** A deposit's other half. */
const restLine = (data: NoticeData) => data.deposit && data.restAtVenue
  ? ` The other ${rupees(data.restAtVenue)} is paid to ${data.hostName || "the host"} at the venue.` : "";

/** What a newly confirmed guest owes, added to "you're in". */
function payLine(data: NoticeData) {
  if (!data.amount) return "";
  const host = data.hostName || "the host";
  if (data.payAtVenue) return ` Pay ${rupees(data.amount)} to ${host} at the venue.`;
  return ` Next, pay ${rupees(data.amount)} online${data.dueAt ? ` by ${momentLabel(data.dueAt)} IST` : ""}, or your place goes to the next person.${restLine(data)}`;
}
const refundLine = (data: NoticeData) => data.refundDue && data.amount
  ? ` Your payment of ${rupees(data.amount)} comes back to you.` : "";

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
      return data.amount && !data.payAtVenue
        ? { ...base, title: `You're in: pay to keep your place at ${t}`, body: `Your place is confirmed.${payLine(data)}`, cta: "Pay now" }
        : { ...base, title: `You're in: ${t}`, body: `Your place is confirmed. Your entry pass and the group chat are ready in Mehfil.${payLine(data)}` };
    case "promoted":
      return { ...base, title: `A place opened up. You're in: ${t}`, body: `You moved up from the waitlist and your place is confirmed.${payLine(data) || " Your entry pass and the group chat are ready."}`, cta: data.amount && !data.payAtVenue ? "Pay now" : base.cta };
    case "waitlist_review":
      return { ...base, title: `A place opened up at ${t}`, body: "You moved up from the waitlist. Your request is now with the host to review." };
    case "waitlisted":
      return { ...base, title: `You're on the waitlist for ${t}`, body: "It's full right now. If a place opens, you move up automatically and we'll let you know." };
    case "declined":
      return { ...base, view: "discover", cta: "Find another gathering", showDetails: false, title: `Your request for ${t} wasn't accepted`, body: "The host couldn't fit everyone this time. There are other gatherings coming up." };
    case "removed":
      return { ...base, showDetails: false, title: `You're no longer on the guest list for ${t}`, body: `The host removed your place.${refundLine(data)} If you think this is a mistake, you can report a concern from the gathering page.` };
    case "cancelled":
      return { ...base, view: "discover", cta: "Find another gathering", title: `${t} has been cancelled`, body: `The host cancelled this gathering. Sorry about that.${refundLine(data)}` };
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
    case "payment_reminder":
      return { ...base, cta: "Pay now", title: `Pay for ${t} by ${data.dueAt ? momentLabel(data.dueAt) : "the deadline"}`, body: `Your place isn't paid yet. Pay ${rupees(data.amount)} online, or the place is released for the next person.${restLine(data)}` };
    case "payment_expired":
      return { ...base, showDetails: false, title: `Your place at ${t} was released`, body: "Payment wasn't made by the deadline, so the place went to the next person. You can ask again if there's room." };
    case "payment_received":
      return { ...base, title: `Payment confirmed for ${t}`, body: `Your ${rupees(data.amount)} has been received.${data.deposit && data.restAtVenue ? ` Bring ${rupees(data.restAtVenue)} for ${data.hostName || "the host"} at the venue.` : ""} You're all set: your entry pass is in Mehfil.` };
    case "host_payment_received":
      return { ...base, view: "host", cta: "Open Host studio", category: "hostAlerts", title: `${data.guestName || "A guest"} paid for ${t}`, body: `${rupees(data.amount)} was paid online through Razorpay into your account. It reaches your bank in about 2 working days.` };
    case "host_refund_failed":
      return { ...base, view: "host", cta: "Open Host studio", category: "hostAlerts", showDetails: false, title: `A refund for ${t} couldn't be sent`, body: `Razorpay couldn't refund ${rupees(data.amount)}${data.guestName ? ` to ${data.guestName}` : ""}, often because your Razorpay balance was too low. Please send it back yourself, then mark it refunded in Host studio.` };
    case "payment_not_received":
      return { ...base, cta: "Check payment", title: `${data.hostName || "The host"} hasn't received your payment for ${t}`, body: `They couldn't find your ${rupees(data.amount)} in their account. Check the UPI reference or pay again${data.dueAt ? ` by ${momentLabel(data.dueAt)} IST` : ""} to keep your place.` };
    case "refund_due":
      return { ...base, showDetails: false, title: `Your refund for ${t} is on its way`, body: `You gave up your place more than a day ahead, so your payment comes back to you. Online payments go back to the account you paid from, usually within 5–7 working days.` };
    case "refunded":
      return { ...base, showDetails: false, title: `Your refund for ${t} has been sent`, body: `${rupees(data.amount)} is on its way back to you. Online payments reach the account you paid from within 5–7 working days. If it hasn't arrived by then, report a concern from the gathering page.` };
    case "host_price_lowered":
      return { ...base, view: "host", cta: "Open Host studio", category: "hostAlerts", showDetails: false, title: `Refunds owed after lowering the price of ${t}`, body: `${plural(data.count || 1, "guest", "guests")} had already paid the old price, ${rupees(data.amount)} more in total. Send each of them the difference by UPI. Guests who hadn't paid yet now owe the new price.` };
    case "late_payment_kept":
      return { ...base, title: `You're back in: ${t}`, body: `Your payment came in just after the deadline, and your place was still free, so it's yours again with a new entry pass. Razorpay has confirmed your payment, so there's nothing more to pay online.` };
    case "late_payment_refund":
      return { ...base, showDetails: false, title: `Your payment for ${t} is being refunded`, body: `Your payment came in after the deadline and your place had already gone to someone else, so it's being refunded in full to the account you paid from.` };
    case "host_payment_sent":
      return { ...base, view: "host", cta: "Confirm payment", category: "hostAlerts", title: `${data.guestName || "A guest"} paid for ${t}`, body: `They say they've sent ${rupees(data.amount)} (UPI reference ending ${data.paymentRef || "…"}). Check your bank app, then mark it received in Host studio.` };
    case "host_payment_expired":
      return { ...base, view: "host", cta: "Open Host studio", category: "hostAlerts", title: `${data.guestName || "A guest"}'s place at ${t} was released`, body: "They didn't pay by the deadline. The place is open again and anyone on the waitlist moves up." };
    case "host_refund_due":
      return { ...base, view: "host", cta: "Open Host studio", category: "hostAlerts", title: `Refund ${rupees(data.amount)} to ${data.guestName || "a guest"}`, body: data.latePayment
        ? `${data.guestName || "They"} paid for ${t} just after the deadline (UPI reference ending ${data.paymentRef || "…"}), but the place had already gone. Check your bank app, send the amount back by UPI, then mark it refunded in Host studio.`
        : `${data.guestName || "They"} paid for ${t} and has lost their place in a way that's refunded. Send the amount back by UPI, then mark it refunded in Host studio.` };
    case "host_new_gathering":
      return { ...base, category: "followedHosts", title: `${data.hostName || "A host you follow"} is hosting: ${t}`, body: "Places at small gatherings go quickly. Have a look and ask to join if it suits you." };
    case "host_feedback":
      return { ...base, view: "reviews", cta: "Rate your guests", category: "hostAlerts", showDetails: false, title: `How did ${t} go?`, body: "Rate the guests who came. Each one sees theirs once they've rated you too." };
    default:
      return { ...base, title: t, body: "There's an update about this gathering." };
  }
}

/** "Thu, 31 Dec · 6 pm IST · Kothrud, Pune" for the details line. */
export function noticeDetails(data: NoticeData) {
  return [data.eventDate && dateLabel(data.eventDate), data.eventTime && `${timeLabel(data.eventTime)} IST`, [data.area, data.city].filter(Boolean).join(", ")]
    .filter(Boolean).join(" · ");
}

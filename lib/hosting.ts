import type { Event, Request, State } from "@/types/domain";
import { eventHasStarted } from "@/lib/live-flow";
import { eventHasEnded } from "@/lib/plans";
import { rupees } from "@/lib/formatters";

const firstName = (name?: string) => (name || "the guest").split(" ")[0];
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const sum = (numbers: number[]) => numbers.reduce((total, n) => total + n, 0);

/** A refund the host has to send themselves: paid in person, or Razorpay couldn't do it. */
export const refundToSend = (r: Request) => r.payment?.status === "refund_failed" || (r.payment?.status === "refund_due" && r.payment.method === "cash");
/** Money on its way back, or owed, to someone who no longer has a place. */
export const refundOpen = (r: Request) => r.status !== "approved" && ["refund_due", "refund_pending", "refund_failed"].includes(r.payment?.status || "");

export type Hosted = { event: Event; asking: number; taken: number; places: number; waitlisted: number; refunds: number; came: number; confirmed: number };

/** Everything someone hosts: what's coming up, soonest first, and what's over, latest first. */
export function hostedGatherings(state: Pick<State, "events" | "requests">, userId: string, today: string, nowTime: string) {
  const all = state.events.filter((e) => e.host === userId).map((event): Hosted => {
    const requests = state.requests.filter((r) => r.eventId === event.id);
    const confirmed = requests.filter((r) => r.status === "approved");
    // Requests close when the gathering starts. A friend is decided with the guest who invited them.
    const open = event.status !== "cancelled" && !eventHasStarted(event.date, event.time, today, nowTime);
    return {
      event, places: event.capacity - 1, taken: sum(confirmed.map((r) => r.seats ?? 1)), confirmed: confirmed.length, came: confirmed.filter((r) => r.checkedIn).length,
      asking: open ? requests.filter((r) => r.status === "pending" && !r.companionOf).length : 0,
      waitlisted: requests.filter((r) => r.status === "waitlisted" && !r.companionOf).length,
      refunds: requests.filter((r) => refundOpen(r) && refundToSend(r)).length,
    };
  });
  const when = ({ event }: Hosted) => `${event.date} ${event.time}`;
  const over = ({ event }: Hosted) => event.status === "cancelled" || eventHasEnded(event, today, nowTime);
  return {
    current: all.filter((h) => !over(h)).sort((a, b) => when(a).localeCompare(when(b))),
    past: all.filter(over).sort((a, b) => when(b).localeCompare(when(a))),
  };
}

/** What goes back if the host takes these places away. Mirrors mehfil_payment_state: everything, the payment fee included. */
function moneyBack(requests: Request[]) {
  const paid = requests.filter((r) => r.payment?.status === "received");
  const online = paid.filter((r) => r.payment!.method !== "cash");
  const exact = online.every((r) => r.payment!.chargePaise);
  return {
    cash: sum(paid.filter((r) => r.payment!.method === "cash").map((r) => r.payment!.amount)),
    online: sum(online.map((r) => exact ? r.payment!.chargePaise! / 100 : r.payment!.online ?? r.payment!.amount)),
    fee: exact ? "payment fee included" : "plus the payment fee",
  };
}

/** What cancelling does, in sentences, before the host does it. */
export function cancelMeans(requests: Request[]) {
  const active = requests.filter((r) => ["pending", "approved", "waitlisted"].includes(r.status));
  const going = active.filter((r) => r.status === "approved").length;
  const waiting = active.length - going;
  const { cash, online, fee } = moneyBack(active);
  return [
    active.length ? `We'll tell ${[going && `the ${count(going, "person", "people")} going`, waiting && `the ${count(waiting, "person", "people")} waiting`].filter(Boolean).join(" and ")}.` : "Nobody has asked to join yet.",
    online && `${rupees(online)} goes back to the people who paid online, from your Razorpay account, ${fee}.`,
    cash && `You'll need to give back ${rupees(cash)} that was paid to you in person.`,
    "This can't be undone.",
  ].filter(Boolean).join(" ");
}

/** What taking away one guest's place does. `all` is everyone who asked to join the gathering. */
export function removeMeans(request: Request, all: Request[], joinMode: Event["joinMode"]) {
  const friend = all.find((r) => r.companionOf === request.id && r.status === "approved");
  const inviter = request.companionOf ? all.find((r) => r.id === request.companionOf) : undefined;
  const { cash, online, fee } = moneyBack([request]);
  const name = firstName(request.guestName);
  return [
    `We'll tell ${name}, and they can't ask to join this one again.`,
    friend && `${firstName(friend.guestName)} is their +1 and loses their place too.`,
    inviter && `${firstName(inviter.guestName)} keeps their own place.`,
    inviter?.payment?.status === "received" && `${firstName(inviter.guestName)} paid for both, and that isn't refunded automatically.`,
    online && `${rupees(online)} goes back to them from your Razorpay account, ${fee}.`,
    cash && `You'll need to give back the ${rupees(cash)} they paid you.`,
    all.some((r) => r.status === "waitlisted") && (joinMode === "open" ? "The first person on the waitlist who fits gets the place." : "The first person on the waitlist who fits comes to you for an answer."),
  ].filter(Boolean).join(" ");
}

/** When the door is open: from two hours before the start until the end, on the day. Mirrors mehfil_check_in. */
export function doorState(event: Pick<Event, "date" | "time" | "end">, today: string, nowTime: string): { state: "before" | "open" | "closed"; opens: string } {
  const start = Number(event.time.slice(0, 2)) * 60 + Number(event.time.slice(3, 5));
  const at = Math.max(0, start - 120);
  const opens = `${String(Math.floor(at / 60)).padStart(2, "0")}:${String(at % 60).padStart(2, "0")}`;
  const state = event.date > today || (event.date === today && nowTime < opens) ? "before" : event.date < today || nowTime > event.end ? "closed" : "open";
  return { state, opens };
}

/** An entry code as it is stored: people type it in small letters and with spaces. A scanned pass is left alone. */
export function entryCode(text: string) {
  const code = text.trim().replace(/\s+/g, "");
  return /^mf-?[0-9a-f]+$/i.test(code) ? code.toUpperCase().replace(/^MF-?/, "MF-") : code;
}

const REASONS: Array<[RegExp, string]> = [
  [/invalid pass/i, "That pass isn't for this gathering, or their place was given up."],
  [/pass already used/i, "That pass has already been used."],
  [/check-in (opens|is available)/i, "Check-in opens two hours before the start and closes when the gathering ends."],
  [/checked-in event/i, "Someone is already checked in, so this can't be cancelled here."],
  [/started event/i, "This has already started, so it can't be cancelled."],
  [/event is closed|event not found/i, "This gathering has started or been cancelled, so that can't change any more."],
  [/invalid reservation transition|reservation not found|decide on the guest/i, "Their request has changed since you opened this page. Have another look."],
  [/invalid payment update/i, "That payment has already changed. Have another look."],
  [/only the host/i, "Only the host can do that."],
];

/** Why something in Host studio was refused, in our words. */
export function hostProblem(message: string) {
  return REASONS.find(([pattern]) => pattern.test(message))?.[1] || "That didn't go through. Check your connection and try again.";
}
export const inOurWords = (error: unknown) => new Error(hostProblem((error as Error)?.message || ""));

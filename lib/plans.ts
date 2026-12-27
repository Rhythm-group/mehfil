import type { Event, Request, State } from "@/types/domain";
import { eventHasStarted } from "@/lib/live-flow";

export type Plan = { request: Request; event: Event };
export type PlanGroups = Record<"today" | "toPay" | "comingUp" | "waiting" | "past", Plan[]>;

export function eventHasEnded(event: Event, today: string, nowTime: string) {
  return event.date < today || (event.date === today && event.end <= nowTime);
}

const isWaiting = (request: Request) => request.status === "pending" || request.status === "waitlisted";
/** An unpaid place is released at its deadline, so it stands apart from the rest. */
export const owesNow = ({ request, event }: Plan) =>
  event.status !== "cancelled" && request.status === "approved" && request.payment?.status === "due";

/** Everything the user asked to join, sorted into what matters now, next and later. Each gathering is in one group. */
export function groupPlans(state: Pick<State, "events" | "requests">, userId: string, today: string, nowTime: string): PlanGroups {
  const groups: PlanGroups = { today: [], toPay: [], comingUp: [], waiting: [], past: [] };
  for (const request of state.requests) {
    const event = request.user === userId && state.events.find((e) => e.id === request.eventId);
    if (!event) continue;
    const plan = { request, event };
    const calledOff = event.status === "cancelled";
    if (eventHasEnded(event, today, nowTime)) groups.past.push(plan);
    // Someone may be counting on it, so a gathering the host called off stays in view until its day.
    else if (calledOff) groups.comingUp.push(plan);
    else if (request.status === "approved" && event.date === today) groups.today.push(plan);
    else if (owesNow(plan)) groups.toPay.push(plan);
    else if (request.status === "approved") groups.comingUp.push(plan);
    else if (isWaiting(request) && !eventHasStarted(event.date, event.time, today, nowTime)) groups.waiting.push(plan);
    else groups.past.push(plan);
  }
  const when = ({ event }: Plan) => `${event.date} ${event.time}`;
  const soonest = (a: Plan, b: Plan) => when(a).localeCompare(when(b));
  groups.today.sort(soonest); groups.comingUp.sort(soonest); groups.waiting.sort(soonest);
  // No deadline means there was no time left to set one: those come first.
  groups.toPay.sort((a, b) => (a.request.payment?.dueAt || "").localeCompare(b.request.payment?.dueAt || "") || soonest(a, b));
  groups.past.sort((a, b) => soonest(b, a));
  return groups;
}

export type PlanStatus = { text: string; tone: "good" | "wait" | "bad" | "plain" };

/** Where the user stands with a gathering, in a few words. */
export function planStatus({ request, event }: Plan, today: string, nowTime: string): PlanStatus {
  const host = event.hostInfo?.name.split(" ")[0] || "the host";
  const ended = eventHasEnded(event, today, nowTime);
  if (event.status === "cancelled") return { text: "Cancelled by the host", tone: "bad" };
  if (request.checkedIn) return { text: ended ? "You were there" : "You're checked in", tone: "good" };
  switch (request.status) {
    case "approved":
      if (ended) return { text: "You had a place", tone: "plain" };
      if (request.companionOf) return { text: `You're going as ${request.partnerName ? `${request.partnerName}'s` : "a friend's"} +1`, tone: "good" };
      if (request.seats === 2 && !request.friendToken) return { text: `You and ${request.partnerName || "your +1"} are going`, tone: "good" };
      return { text: "You're going", tone: "good" };
    case "pending": case "waitlisted":
      if (eventHasStarted(event.date, event.time, today, nowTime)) return { text: "Your place wasn't confirmed", tone: "plain" };
      return { text: request.status === "waitlisted" ? "You're on the waitlist" : `Waiting for ${host} to say yes`, tone: "wait" };
    case "declined": return { text: "Your request wasn't accepted", tone: "plain" };
    case "removed": return { text: "The host removed your place", tone: "plain" };
    case "cancelled": return { text: "You're not going", tone: "plain" };
    default: return { text: "You had a place", tone: "plain" };
  }
}

const DAY = 24 * 60 * 60 * 1000;

/**
 * What happens to a payment if the guest gives up their place now. Mirrors mehfil_payment_state in the
 * database: the ticket comes back until 24 hours before the start, and the payment fee never does.
 */
export function leavingRefund({ request, event }: Plan, now = Date.now()): { kind: "online" | "cash" | "none"; amount: number } | null {
  const payment = request.payment;
  if (payment?.status !== "received") return null;
  const cash = payment.method === "cash";
  const paid = cash ? payment.amount : payment.online ?? payment.amount;
  const inTime = now <= Date.parse(`${event.date}T${event.time.slice(0, 5)}:00+05:30`) - DAY;
  return { kind: inTime ? cash ? "cash" : "online" : "none", amount: paid };
}

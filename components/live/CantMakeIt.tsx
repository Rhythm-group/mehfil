"use client";

import type { Event } from "@/types/domain";
import { livePost } from "@/lib/api/live";
import { rupees } from "@/lib/formatters";
import { eventHasStarted } from "@/lib/live-flow";
import { leavingRefund } from "@/lib/plans";
import ConfirmAction from "./ConfirmAction";
import { useLive } from "./LiveContext";

/**
 * Give up a place, or take back a request, after reading what happens to the place, the +1 and the
 * money. Once the gathering has started a place can't be passed on, so it points to the room instead.
 */
export default function CantMakeIt({ event }: { event: Event }) {
  const { state, userId, run, linkTo, today, nowTime } = useLive();
  const request = state.requests.find((r) => r.eventId === event.id && r.user === userId);
  if (!request) return null;
  const cancel = (message: string) => () => run(() => livePost(`/events/${event.id}/cancel`, {}), message);
  const friend = request.seats === 2 ? request.friendToken ? "Your +1 link stops working." : `${request.partnerName || "Your +1"} loses their place too.` : "";

  if (request.status !== "approved") {
    return <ConfirmAction label="Cancel request" question="Cancel your request?" yes="Yes, cancel it" no="Keep it" onConfirm={cancel("Request cancelled.")}>
      {friend} You can ask again later if there&apos;s room.
    </ConfirmAction>;
  }
  if (eventHasStarted(event.date, event.time, today, nowTime)) {
    return <p>Can&apos;t make it after all? <a {...linkTo("room", event.id)}>Let the host know in the room</a>.</p>;
  }
  const refund = leavingRefund({ request, event });
  const host = event.hostInfo?.name.split(" ")[0] || "The host";
  return <ConfirmAction label="I can't make it" question="Give up your place?" yes="Yes, give up my place" no="Keep my place"
    onConfirm={cancel("Your place has been given up. Thanks for letting the host know.")}>
    It goes to the next person on the waitlist and the host is told. {friend}{" "}
    {refund?.kind === "online" && <>Your {rupees(refund.amount)} goes back to the account you paid from. The payment fee isn&apos;t returned. </>}
    {refund?.kind === "cash" && <>{host} will be asked to give back your {rupees(refund.amount)}. </>}
    {refund?.kind === "none" && <><strong>It&apos;s less than 24 hours away, so your {rupees(refund.amount)} won&apos;t be refunded.</strong> </>}
    You can ask again later if there&apos;s room.
  </ConfirmAction>;
}

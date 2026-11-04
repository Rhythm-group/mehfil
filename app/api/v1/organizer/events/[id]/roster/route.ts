import { NextRequest, NextResponse } from "next/server";
import { EventService, QuotaService, store, successResponse, errorResponse } from "@/server";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const hostUserId = req.headers.get("x-user-id") || req.nextUrl.searchParams.get("hostUserId");

  const event = store.getEvent(id);
  if (!event) {
    return NextResponse.json(errorResponse("Gathering not found", 404), { status: 404 });
  }

  if (hostUserId && event.host !== hostUserId) {
    return NextResponse.json(errorResponse("Only the event host can access the roster", 403), {
      status: 403,
    });
  }

  const allRequests = store.getRequests(id);
  const attendees = allRequests.filter((r) => r.status === "approved");
  const pending = allRequests.filter((r) => r.status === "pending");
  const waitlist = allRequests.filter((r) => r.status === "waitlisted");
  const quota = QuotaService.getQuotaBreakdown(event);

  return NextResponse.json(
    successResponse({
      event: {
        id: event.id,
        title: event.title,
        capacity: event.capacity,
        joinMode: event.joinMode,
      },
      quota,
      counts: {
        confirmed: attendees.length,
        pendingReview: pending.length,
        waitlisted: waitlist.length,
      },
      attendees,
      pending,
      waitlist,
    }),
  );
}


import { NextRequest, NextResponse } from "next/server";
import { store, successResponse, errorResponse } from "@/server";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { eventId, hostUserId, qrToken } = body;

    if (!eventId || !qrToken) {
      return NextResponse.json(errorResponse("eventId and qrToken are required", 400), {
        status: 400,
      });
    }

    const event = store.getEvent(eventId);
    if (!event) {
      return NextResponse.json(errorResponse("Gathering not found", 404), { status: 404 });
    }

    if (hostUserId && event.host !== hostUserId) {
      return NextResponse.json(errorResponse("Only the host can check guests in", 403), {
        status: 403,
      });
    }

    const request = store
      .getRequests(eventId)
      .find((r) => r.token.trim() === qrToken.trim() || r.ticketCode === qrToken.trim());

    if (!request) {
      return NextResponse.json(errorResponse("Invalid entry pass or QR token", 404), {
        status: 404,
      });
    }

    if (request.status !== "approved") {
      return NextResponse.json(
        errorResponse(`This pass is not approved (Status: ${request.status})`, 400),
        { status: 400 },
      );
    }

    if (request.checkedIn) {
      return NextResponse.json(
        errorResponse("This ticket has already been checked in.", 409),
        { status: 409 },
      );
    }

    store.updateRequest(request.id, {
      checkedIn: true,
    });

    return NextResponse.json(
      successResponse({
        checkedIn: true,
        guestId: request.user,
        ticketCode: request.ticketCode,
        message: `✓ Guest ${request.user} successfully checked in.`,
      }),
    );
  } catch (err) {
    return NextResponse.json(errorResponse((err as Error).message, 400), { status: 400 });
  }
}


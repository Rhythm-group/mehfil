import { NextRequest, NextResponse } from "next/server";
import { EventService, successResponse, errorResponse } from "@/server";
import type { Event } from "@/types/domain";

export async function GET(req: NextRequest) {
  const category = req.nextUrl.searchParams.get("category") || undefined;
  const city = req.nextUrl.searchParams.get("city") || undefined;

  const events = await EventService.listEventsAsync({ category, city });
  return NextResponse.json(successResponse(events));
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Event;
    if (!body || !body.title || !body.host) {
      return NextResponse.json(errorResponse("Event title and host are required", 400), {
        status: 400,
      });
    }

    const res = await EventService.createEventAsync(body);
    if (!res.success) {
      return NextResponse.json(errorResponse(res.error || "Event creation failed", 403), {
        status: 403,
      });
    }

    return NextResponse.json(successResponse(res.event, 201), { status: 201 });
  } catch (err) {
    return NextResponse.json(errorResponse((err as Error).message, 400), { status: 400 });
  }
}

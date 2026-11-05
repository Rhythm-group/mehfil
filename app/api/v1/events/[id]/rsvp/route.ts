import { NextRequest, NextResponse } from "next/server";
import { EventService, QuotaService, successResponse, errorResponse } from "@/server";
import type { Gender } from "@/types/conditions";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const body = await req.json();
    const { userId, gender, note } = body as {
      userId: string;
      gender: Gender;
      note?: string;
    };

    if (!userId) {
      return NextResponse.json(errorResponse("userId is required", 400), { status: 400 });
    }

    const event = EventService.getEventById(id);
    if (!event) {
      return NextResponse.json(errorResponse("Gathering not found", 404), { status: 404 });
    }

    const result = QuotaService.reserveSlot(event, userId, gender, note || "");
    const statusCode = result.status === "rejected" ? 400 : result.status === "waitlisted" ? 202 : 200;

    return NextResponse.json(successResponse(result, statusCode), { status: statusCode });
  } catch (err) {
    return NextResponse.json(errorResponse((err as Error).message, 400), { status: 400 });
  }
}


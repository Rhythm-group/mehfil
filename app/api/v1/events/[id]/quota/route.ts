import { NextRequest, NextResponse } from "next/server";
import { EventService, QuotaService, successResponse, errorResponse } from "@/server";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const event = EventService.getEventById(id);

  if (!event) {
    return NextResponse.json(errorResponse("Gathering not found", 404), { status: 404 });
  }

  const breakdown = QuotaService.getQuotaBreakdown(event);
  return NextResponse.json(successResponse(breakdown));
}


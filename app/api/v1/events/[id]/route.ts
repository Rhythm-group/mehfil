import { NextRequest, NextResponse } from "next/server";
import { EventService, successResponse, errorResponse } from "@/server";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const viewerUserId = req.headers.get("x-user-id") || req.nextUrl.searchParams.get("userId") || undefined;

  const event = await EventService.getEventByIdAsync(id, viewerUserId);
  if (!event) {
    return NextResponse.json(errorResponse("Gathering not found", 404), { status: 404 });
  }

  return NextResponse.json(successResponse(event));
}

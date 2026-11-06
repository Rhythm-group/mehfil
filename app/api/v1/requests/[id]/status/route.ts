import { NextRequest, NextResponse } from "next/server";
import { DatabaseRepository } from "@/server/db/supabase-repo";
import { successResponse, errorResponse } from "@/server/api/response";
import type { Request } from "@/types/domain";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const body = await req.json();
    const status = body?.status as Request["status"];

    if (!["approved", "declined", "removed", "cancelled"].includes(status)) {
      return NextResponse.json(errorResponse("Invalid status value", 400), { status: 400 });
    }

    const updated = await DatabaseRepository.updateRequestStatus(id, status);
    if (!updated) {
      return NextResponse.json(errorResponse("Request not found", 404), { status: 404 });
    }

    return NextResponse.json(successResponse(updated));
  } catch (err) {
    return NextResponse.json(errorResponse((err as Error).message, 400), { status: 400 });
  }
}


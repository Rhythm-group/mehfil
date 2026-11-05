import { NextRequest, NextResponse } from "next/server";
import { QuotaService, successResponse, errorResponse } from "@/server";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const body = await req.json();
    const { userId } = body;

    if (!userId) {
      return NextResponse.json(errorResponse("userId is required", 400), { status: 400 });
    }

    const result = QuotaService.cancelSlot(id, userId);
    if (!result.cancelled) {
      return NextResponse.json(errorResponse("No active registration found to cancel", 404), {
        status: 404,
      });
    }

    return NextResponse.json(
      successResponse({
        cancelled: true,
        promotedUser: result.promotedUser,
        message: result.promotedUser
          ? `Booking cancelled. Waitlisted guest ${result.promotedUser} was automatically promoted.`
          : "Booking cancelled successfully.",
      }),
    );
  } catch (err) {
    return NextResponse.json(errorResponse((err as Error).message, 400), { status: 400 });
  }
}


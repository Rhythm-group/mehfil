import { NextRequest, NextResponse } from "next/server";
import { KycService, successResponse, errorResponse } from "@/server";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { userId, panNumber, fullName } = body;

    if (!userId || !panNumber || !fullName) {
      return NextResponse.json(
        errorResponse("userId, panNumber, and fullName are required", 400),
        { status: 400 },
      );
    }

    const res = KycService.verifyPan(userId, panNumber, fullName);
    if (!res.success) {
      return NextResponse.json(errorResponse(res.message, 400), { status: 400 });
    }

    return NextResponse.json(successResponse(res));
  } catch (err) {
    return NextResponse.json(errorResponse((err as Error).message, 400), { status: 400 });
  }
}


import { NextRequest, NextResponse } from "next/server";
import { AuthService, successResponse, errorResponse } from "@/server";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { phone } = body;

    if (!phone) {
      return NextResponse.json(errorResponse("Phone number is required", 400), { status: 400 });
    }

    const result = AuthService.sendOtp(phone);
    if (!result.success) {
      return NextResponse.json(errorResponse(result.message, 400), { status: 400 });
    }

    return NextResponse.json(successResponse(result));
  } catch {
    return NextResponse.json(errorResponse("Invalid request payload", 400), { status: 400 });
  }
}


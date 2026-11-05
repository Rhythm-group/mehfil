import { NextRequest, NextResponse } from "next/server";
import { AuthService, successResponse, errorResponse } from "@/server";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { phone, otp, name, email, role } = body;

    if (!phone || !otp) {
      return NextResponse.json(errorResponse("Phone and OTP are required", 400), { status: 400 });
    }

    const result = AuthService.verifyOtpAndLogin(phone, otp, name, email, role);
    if (!result.success) {
      return NextResponse.json(errorResponse(result.error || "Verification failed", 401), { status: 401 });
    }

    return NextResponse.json(successResponse(result));
  } catch (err) {
    return NextResponse.json(errorResponse((err as Error).message, 400), { status: 400 });
  }
}


import { NextRequest, NextResponse } from "next/server";
import { KycService, successResponse, errorResponse } from "@/server";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { userId, aadhaarNumber, otp, action } = body;

    if (!aadhaarNumber) {
      return NextResponse.json(errorResponse("Aadhaar number is required", 400), { status: 400 });
    }

    if (action === "request_otp" || !otp) {
      const res = KycService.requestAadhaarOtp(aadhaarNumber);
      if (!res.success) {
        return NextResponse.json(errorResponse(res.message, 400), { status: 400 });
      }
      return NextResponse.json(successResponse(res));
    }

    if (!userId) {
      return NextResponse.json(errorResponse("User ID is required to complete verification", 400), {
        status: 400,
      });
    }

    const res = KycService.verifyAadhaar(userId, aadhaarNumber, otp);
    if (!res.success) {
      return NextResponse.json(errorResponse(res.message, 400), { status: 400 });
    }

    return NextResponse.json(successResponse(res));
  } catch (err) {
    return NextResponse.json(errorResponse((err as Error).message, 400), { status: 400 });
  }
}


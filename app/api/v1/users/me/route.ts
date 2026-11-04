import { NextRequest, NextResponse } from "next/server";
import { AuthService, successResponse, errorResponse } from "@/server";

export async function GET(req: NextRequest) {
  const userId = req.headers.get("x-user-id") || req.nextUrl.searchParams.get("userId");

  if (!userId) {
    return NextResponse.json(errorResponse("User ID required (via x-user-id header or ?userId=)", 401), {
      status: 401,
    });
  }

  const profile = AuthService.getProfile(userId);
  if (!profile) {
    return NextResponse.json(errorResponse("Profile not found", 404), { status: 404 });
  }

  return NextResponse.json(successResponse(profile));
}

export async function PATCH(req: NextRequest) {
  try {
    const userId = req.headers.get("x-user-id") || req.nextUrl.searchParams.get("userId");
    if (!userId) {
      return NextResponse.json(errorResponse("User ID required", 401), { status: 401 });
    }

    const updates = await req.json();
    const updated = AuthService.updateProfile(userId, updates);

    if (!updated) {
      return NextResponse.json(errorResponse("User not found", 404), { status: 404 });
    }

    return NextResponse.json(successResponse(updated));
  } catch (err) {
    return NextResponse.json(errorResponse((err as Error).message, 400), { status: 400 });
  }
}


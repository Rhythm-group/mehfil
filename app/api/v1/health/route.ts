import { NextResponse } from "next/server";
import { successResponse } from "@/server";

export async function GET() {
  return NextResponse.json(
    successResponse({
      status: "online",
      service: "mehfil-api",
      version: "1.0.0",
      timestamp: new Date().toISOString(),
    }),
  );
}


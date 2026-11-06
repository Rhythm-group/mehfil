import { NextResponse } from "next/server";
import { DatabaseRepository } from "@/server/db/supabase-repo";
import { successResponse } from "@/server/api/response";

export async function GET() {
  const state = await DatabaseRepository.getFullState();
  return NextResponse.json(successResponse(state));
}


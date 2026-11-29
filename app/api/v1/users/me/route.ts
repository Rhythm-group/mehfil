import type { NextRequest } from "next/server";
import { myProfile, updateProfile } from "@/server/production/operations";

export async function GET(req: NextRequest) {
  return myProfile(req);
}

export async function PATCH(req: NextRequest) {
  return updateProfile(req);
}

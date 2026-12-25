import type { NextRequest } from "next/server";
import { completeVerification } from "@/server/production/hosting";

// DigiLocker sends the browser back here after the person approves or declines.
export async function GET(req: NextRequest) {
  return completeVerification(req);
}

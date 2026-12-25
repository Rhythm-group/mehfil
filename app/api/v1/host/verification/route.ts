import type { NextRequest } from "next/server";
import { startVerification, verificationStatus } from "@/server/production/hosting";

export async function GET(req: NextRequest) {
  return verificationStatus(req);
}

export async function POST(req: NextRequest) {
  return startVerification(req);
}

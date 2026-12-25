import type { NextRequest } from "next/server";
import { requestVerification } from "@/server/production/notifications";

export async function POST(req: NextRequest) {
  return requestVerification(req);
}

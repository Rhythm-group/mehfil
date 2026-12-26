import type { NextRequest } from "next/server";

// Sending a backlog of emails can take a while; allow up to a minute.
export const maxDuration = 60;
import { sendRoute } from "@/server/production/notifications";

export async function POST(req: NextRequest) {
  return sendRoute(req);
}

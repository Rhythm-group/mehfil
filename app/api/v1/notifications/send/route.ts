import type { NextRequest } from "next/server";
import { sendRoute } from "@/server/production/notifications";

export async function POST(req: NextRequest) {
  return sendRoute(req);
}

import type { NextRequest } from "next/server";
import { emailWebhook } from "@/server/production/notifications";

export async function POST(req: NextRequest) {
  return emailWebhook(req);
}

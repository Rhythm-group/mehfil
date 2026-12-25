import type { NextRequest } from "next/server";
import { markRead } from "@/server/production/notifications";

export async function POST(req: NextRequest) {
  return markRead(req);
}

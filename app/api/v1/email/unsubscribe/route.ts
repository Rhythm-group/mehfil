import type { NextRequest } from "next/server";
import { unsubscribe } from "@/server/production/notifications";

export async function POST(req: NextRequest) {
  return unsubscribe(req);
}

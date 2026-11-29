import type { NextRequest } from "next/server";
import { createEvent, listEvents } from "@/server/production/operations";

export async function GET(req: NextRequest) {
  return listEvents(req);
}

export async function POST(req: NextRequest) {
  return createEvent(req);
}

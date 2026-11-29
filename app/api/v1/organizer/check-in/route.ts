import type { NextRequest } from "next/server";
import { checkIn } from "@/server/production/operations";

export async function POST(req: NextRequest) {
  return checkIn(req);
}

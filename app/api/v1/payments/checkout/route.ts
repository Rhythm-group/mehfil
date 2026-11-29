import type { NextRequest } from "next/server";
import { unavailable } from "@/server/production/operations";

export async function POST(_req: NextRequest) {
  return unavailable("Online payment");
}

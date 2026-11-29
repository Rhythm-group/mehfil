import type { NextRequest } from "next/server";
import { state } from "@/server/production/operations";

export async function GET(req: NextRequest) {
  return state(req);
}

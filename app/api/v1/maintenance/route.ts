import type { NextRequest } from "next/server";
import { maintenanceRoute } from "@/server/production/maintenance";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  return maintenanceRoute(req);
}

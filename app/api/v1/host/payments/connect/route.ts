import type { NextRequest } from "next/server";
import { startGatewayConnect } from "@/server/production/gateway";

export async function POST(req: NextRequest) {
  return startGatewayConnect(req);
}

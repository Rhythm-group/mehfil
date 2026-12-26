import type { NextRequest } from "next/server";
import { completeGatewayConnect } from "@/server/production/gateway";

export async function GET(req: NextRequest) {
  return completeGatewayConnect(req);
}

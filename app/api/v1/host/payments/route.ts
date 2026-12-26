import type { NextRequest } from "next/server";
import { hostGatewayStatus } from "@/server/production/gateway";

export async function GET(req: NextRequest) {
  return hostGatewayStatus(req);
}

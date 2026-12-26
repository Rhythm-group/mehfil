import type { NextRequest } from "next/server";
import { disconnectGateway } from "@/server/production/gateway";

export async function POST(req: NextRequest) {
  return disconnectGateway(req);
}

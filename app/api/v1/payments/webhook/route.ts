import type { NextRequest } from "next/server";
import { gatewayWebhook } from "@/server/production/gateway";

/** Razorpay webhooks: payment links paid, refunds processed or failed, apps disconnected. */
export async function POST(req: NextRequest) {
  return gatewayWebhook(req);
}

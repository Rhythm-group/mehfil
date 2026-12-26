import type { NextRequest } from "next/server";
import { syncPayments } from "@/server/production/gateway";

// Refunds and link clean-up call Razorpay one place at a time.
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  return syncPayments(req);
}

import type { NextRequest } from "next/server";
import { getHostPayment, saveHostPayment } from "@/server/production/payments";

export async function GET(req: NextRequest) {
  return getHostPayment(req);
}

export async function PUT(req: NextRequest) {
  return saveHostPayment(req);
}

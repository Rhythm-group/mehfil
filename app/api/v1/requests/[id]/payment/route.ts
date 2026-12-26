import type { NextRequest } from "next/server";
import { settlePayment } from "@/server/production/payments";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return settlePayment(req, id);
}

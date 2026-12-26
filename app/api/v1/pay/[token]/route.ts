import type { NextRequest } from "next/server";
import { payFromEmail } from "@/server/production/gateway";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  return payFromEmail(req, token);
}

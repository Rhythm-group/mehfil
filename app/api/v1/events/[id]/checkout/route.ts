import type { NextRequest } from "next/server";
import { checkout } from "@/server/production/gateway";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return checkout(req, id);
}

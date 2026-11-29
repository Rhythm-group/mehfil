import type { NextRequest } from "next/server";
import { decide } from "@/server/production/operations";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return decide(req, id);
}

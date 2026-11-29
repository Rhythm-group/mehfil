import type { NextRequest } from "next/server";
import { reserve } from "@/server/production/operations";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return reserve(req, id);
}

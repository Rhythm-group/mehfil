import type { NextRequest } from "next/server";
import { quota } from "@/server/production/operations";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return quota(req, id);
}

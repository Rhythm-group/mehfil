import type { NextRequest } from "next/server";
import { quota } from "@/server/production/operations";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return quota(id);
}

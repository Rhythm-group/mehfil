import type { NextRequest } from "next/server";
import { cancelEvent } from "@/server/production/operations";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return cancelEvent(req, id);
}

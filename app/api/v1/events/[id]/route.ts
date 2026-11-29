import type { NextRequest } from "next/server";
import { eventDetail } from "@/server/production/operations";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return eventDetail(req, id);
}

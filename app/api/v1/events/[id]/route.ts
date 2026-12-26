import type { NextRequest } from "next/server";
import { editEvent, eventDetail } from "@/server/production/operations";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return eventDetail(req, id);
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  return editEvent(req, (await params).id);
}

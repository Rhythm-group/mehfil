import type { NextRequest } from "next/server";
import { roster } from "@/server/production/operations";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return roster(req, id);
}

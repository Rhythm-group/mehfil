import type { NextRequest } from "next/server";
import { cancel } from "@/server/production/operations";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return cancel(req, id);
}

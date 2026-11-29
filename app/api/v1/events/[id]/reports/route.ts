import type { NextRequest } from "next/server";
import { submitReport } from "@/server/production/operations";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return submitReport(req, id);
}

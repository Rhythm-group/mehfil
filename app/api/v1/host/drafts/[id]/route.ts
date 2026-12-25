import type { NextRequest } from "next/server";
import { deleteDraft } from "@/server/production/hosting";

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return deleteDraft(req, id);
}

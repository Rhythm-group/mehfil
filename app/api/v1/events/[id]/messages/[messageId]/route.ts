import type { NextRequest } from "next/server";
import { moderateMessage } from "@/server/production/room";

// Pin, unpin (host only) or delete (host, or the message's author).
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string; messageId: string }> }) {
  const { id, messageId } = await params;
  return moderateMessage(req, id, messageId);
}

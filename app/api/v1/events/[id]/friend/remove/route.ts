import type { NextRequest } from "next/server";
import { dropFriend } from "@/server/production/operations";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return dropFriend(req, (await params).id);
}

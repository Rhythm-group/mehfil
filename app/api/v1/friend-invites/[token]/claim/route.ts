import type { NextRequest } from "next/server";
import { claimFriendInvite } from "@/server/production/operations";

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  return claimFriendInvite(req, (await params).token);
}

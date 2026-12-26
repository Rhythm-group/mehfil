import type { NextRequest } from "next/server";
import { setFollow } from "@/server/production/people";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return setFollow(req, (await params).id, true);
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return setFollow(req, (await params).id, false);
}

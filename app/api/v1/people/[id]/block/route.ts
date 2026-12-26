import type { NextRequest } from "next/server";
import { setBlock } from "@/server/production/people";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return setBlock(req, (await params).id, true);
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return setBlock(req, (await params).id, false);
}

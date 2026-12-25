import type { NextRequest } from "next/server";
import { roomInfo } from "@/server/production/room";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return roomInfo(req, id);
}

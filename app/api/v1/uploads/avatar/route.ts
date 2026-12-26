import type { NextRequest } from "next/server";
import { deleteAvatar, uploadAvatar } from "@/server/production/people";

export async function POST(req: NextRequest) {
  return uploadAvatar(req);
}

export async function DELETE(req: NextRequest) {
  return deleteAvatar(req);
}

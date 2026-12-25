import type { NextRequest } from "next/server";
import { uploadCover } from "@/server/production/hosting";

export async function POST(req: NextRequest) {
  return uploadCover(req);
}

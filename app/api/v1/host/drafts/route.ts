import type { NextRequest } from "next/server";
import { listDrafts, saveDraft } from "@/server/production/hosting";

export async function GET(req: NextRequest) {
  return listDrafts(req);
}

export async function POST(req: NextRequest) {
  return saveDraft(req);
}

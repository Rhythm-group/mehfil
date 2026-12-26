import type { NextRequest } from "next/server";
import { getPerson } from "@/server/production/people";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return getPerson(req, (await params).id);
}

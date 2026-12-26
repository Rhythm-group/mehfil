import type { NextRequest } from "next/server";
import { reportPerson } from "@/server/production/people";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return reportPerson(req, (await params).id);
}

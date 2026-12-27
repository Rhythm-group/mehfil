import type { NextRequest } from "next/server";
import { submitGrievance } from "@/server/production/grievances";

export async function POST(req: NextRequest) {
  return submitGrievance(req);
}

import type { NextRequest } from "next/server";
import { hostApplication, myHostApplication } from "@/server/production/operations";

export async function GET(req: NextRequest) {
  return myHostApplication(req);
}

export async function POST(req: NextRequest) {
  return hostApplication(req);
}

import type { NextRequest } from "next/server";
import { exportMyData } from "@/server/production/account";

export async function GET(req: NextRequest) {
  return exportMyData(req);
}

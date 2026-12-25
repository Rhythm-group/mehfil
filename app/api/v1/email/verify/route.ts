import type { NextRequest } from "next/server";
import { confirmEmail } from "@/server/production/notifications";

export async function GET(req: NextRequest) {
  return confirmEmail(req);
}

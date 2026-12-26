import type { NextRequest } from "next/server";
import { deleteMyAccount } from "@/server/production/account";

export async function POST(req: NextRequest) {
  return deleteMyAccount(req);
}

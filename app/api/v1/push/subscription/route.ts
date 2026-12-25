import type { NextRequest } from "next/server";
import { deletePushSubscription, savePushSubscription } from "@/server/production/notifications";

export async function POST(req: NextRequest) {
  return savePushSubscription(req);
}

export async function DELETE(req: NextRequest) {
  return deletePushSubscription(req);
}

import { friendInvite } from "@/server/production/operations";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  return friendInvite((await params).token);
}

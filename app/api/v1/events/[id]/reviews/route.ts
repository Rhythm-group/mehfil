import type { NextRequest } from "next/server";
import { addReview, listReviews } from "@/server/production/operations";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return listReviews(req, id);
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return addReview(req, id);
}

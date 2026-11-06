import { NextRequest, NextResponse } from "next/server";
import { DatabaseRepository } from "@/server/db/supabase-repo";
import { successResponse, errorResponse } from "@/server/api/response";
import type { Review } from "@/types/domain";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const reviews = await DatabaseRepository.getAllReviews(id);
  return NextResponse.json(successResponse(reviews));
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const body = (await req.json()) as Partial<Review>;
    if (!body || !body.from || !body.to || !body.rating) {
      return NextResponse.json(errorResponse("from, to, and rating (1-5) are required", 400), {
        status: 400,
      });
    }

    const review: Review = {
      eventId: id,
      from: body.from,
      to: body.to,
      rating: body.rating,
      tags: body.tags || [],
    };

    const saved = await DatabaseRepository.saveReview(review);
    return NextResponse.json(successResponse(saved, 201), { status: 201 });
  } catch (err) {
    return NextResponse.json(errorResponse((err as Error).message, 400), { status: 400 });
  }
}

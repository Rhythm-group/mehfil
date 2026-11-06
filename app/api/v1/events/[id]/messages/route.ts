import { NextRequest, NextResponse } from "next/server";
import { DatabaseRepository } from "@/server/db/supabase-repo";
import { successResponse, errorResponse } from "@/server/api/response";
import type { Message } from "@/types/domain";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const messages = await DatabaseRepository.getAllMessages(id);
  return NextResponse.json(successResponse(messages));
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const body = (await req.json()) as Partial<Message>;
    if (!body || !body.user || !body.text) {
      return NextResponse.json(errorResponse("user and text are required", 400), { status: 400 });
    }

    const message: Message = {
      id: body.id || crypto.randomUUID(),
      eventId: id,
      user: body.user,
      text: body.text,
    };

    const saved = await DatabaseRepository.saveMessage(message);
    return NextResponse.json(successResponse(saved, 201), { status: 201 });
  } catch (err) {
    return NextResponse.json(errorResponse((err as Error).message, 400), { status: 400 });
  }
}


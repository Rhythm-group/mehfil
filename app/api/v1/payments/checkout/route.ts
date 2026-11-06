import { NextRequest, NextResponse } from "next/server";
import { EventService, DatabaseRepository, store, successResponse, errorResponse } from "@/server";
import type { Request, Gender } from "@/types";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      eventId,
      userId,
      amount,
      paymentMethod = "upi",
      paymentId,
      gender = "prefer_not_to_say",
      note = "",
    } = body as {
      eventId: string;
      userId: string;
      amount: number;
      paymentMethod: "upi" | "card" | "netbanking" | "venue";
      paymentId?: string;
      gender?: Gender;
      note?: string;
    };

    if (!eventId || !userId) {
      return NextResponse.json(
        errorResponse("eventId and userId are required", 400),
        { status: 400 },
      );
    }

    // Retrieve event
    const event = await DatabaseRepository.getEventById(eventId) || EventService.getEventById(eventId);
    if (!event) {
      return NextResponse.json(
        errorResponse("Gathering not found", 404),
        { status: 404 },
      );
    }

    const transactionId =
      paymentId ||
      `MF-TXN-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

    // Check existing request
    const existing = store.getUserEventRequest(event.id, userId);

    let updatedRequest: Request;
    const isApprovalMode = event.joinMode === "approval";
    const paymentStatus = paymentMethod === "venue" ? ("pay-at-venue" as const) : ("paid" as const);

    if (existing) {
      updatedRequest = {
        ...existing,
        paymentStatus,
        paymentMethod,
        paymentId: transactionId,
        paidAmount: amount || event.priceInr || 0,
        paidAt: new Date().toISOString(),
      };
      store.addRequest(updatedRequest);
      await DatabaseRepository.saveRequest(updatedRequest);
    } else {
      const ticketCode = `MF-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
      const token = crypto.randomUUID();

      updatedRequest = {
        id: crypto.randomUUID(),
        eventId: event.id,
        user: userId,
        note,
        status: isApprovalMode ? "pending" : "approved",
        token,
        ticketCode,
        checkedIn: false,
        gender,
        paymentStatus,
        paymentMethod,
        paymentId: transactionId,
        paidAmount: amount || event.priceInr || 0,
        paidAt: new Date().toISOString(),
      };

      store.addRequest(updatedRequest);
      await DatabaseRepository.saveRequest(updatedRequest);
    }

    return NextResponse.json(
      successResponse(
        {
          transactionId,
          request: updatedRequest,
          status: paymentStatus,
          message:
            paymentStatus === "paid"
              ? "Payment verified. Spot confirmed!"
              : "Spot reserved. Payment will be collected at the venue.",
        },
        200,
      ),
      { status: 200 },
    );
  } catch (err) {
    return NextResponse.json(
      errorResponse((err as Error).message, 500),
      { status: 500 },
    );
  }
}


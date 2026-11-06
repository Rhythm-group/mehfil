/**
 * Client-side Database & API Gateway
 *
 * Provides typed functions to fetch and persist Mehfil data directly to the Database
 * via Next.js API Route Handlers.
 */

import type { Event, Request, Message, Review, State } from "@/types/domain";

export async function fetchStateFromDb(): Promise<State | null> {
  try {
    const res = await fetch("/api/v1/state", { cache: "no-store" });
    if (!res.ok) return null;
    const json = await res.json();
    return json.success ? (json.data as State) : null;
  } catch (err) {
    console.warn("[ApiClient] Failed to fetch state from DB, falling back to local cache:", err);
    return null;
  }
}

export async function publishEventToDb(event: Event): Promise<{ success: boolean; event?: Event; error?: string }> {
  try {
    const res = await fetch("/api/v1/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(event),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      return { success: false, error: json.error || "Failed to publish gathering to database" };
    }
    return { success: true, event: json.data as Event };
  } catch (err) {
    return { success: false, error: (err as Error).message };
  }
}

export async function sendRsvpToDb(
  eventId: string,
  payload: { userId: string; gender?: string; note?: string }
): Promise<any> {
  try {
    const res = await fetch(`/api/v1/events/${encodeURIComponent(eventId)}/rsvp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    return await res.json();
  } catch (err) {
    console.error("[ApiClient] Error sending RSVP to DB:", err);
    return null;
  }
}

export async function cancelRsvpInDb(eventId: string, userId: string): Promise<any> {
  try {
    const res = await fetch(`/api/v1/events/${encodeURIComponent(eventId)}/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId }),
    });
    return await res.json();
  } catch (err) {
    console.error("[ApiClient] Error cancelling RSVP in DB:", err);
    return null;
  }
}

export async function updateRequestStatusInDb(
  requestId: string,
  status: Request["status"]
): Promise<any> {
  try {
    const res = await fetch(`/api/v1/requests/${encodeURIComponent(requestId)}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    return await res.json();
  } catch (err) {
    console.error("[ApiClient] Error updating request status in DB:", err);
    return null;
  }
}

export async function sendMessageToDb(
  eventId: string,
  payload: { user: string; text: string; id?: string }
): Promise<any> {
  try {
    const res = await fetch(`/api/v1/events/${encodeURIComponent(eventId)}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    return await res.json();
  } catch (err) {
    console.error("[ApiClient] Error sending message to DB:", err);
    return null;
  }
}

export async function submitReviewToDb(
  eventId: string,
  payload: { from: string; to: string; rating: number; tags?: string[] }
): Promise<any> {
  try {
    const res = await fetch(`/api/v1/events/${encodeURIComponent(eventId)}/reviews`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    return await res.json();
  } catch (err) {
    console.error("[ApiClient] Error submitting review to DB:", err);
    return null;
  }
}

export async function processPaymentToDb(payload: {
  eventId: string;
  userId: string;
  amount: number;
  paymentMethod: "upi" | "card" | "netbanking" | "venue";
  paymentId?: string;
  gender?: string;
  note?: string;
}): Promise<{
  success: boolean;
  request?: Request;
  transactionId?: string;
  error?: string;
}> {
  try {
    const res = await fetch("/api/v1/payments/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      return { success: false, error: json.error || "Payment failed to process" };
    }
    return {
      success: true,
      request: json.data?.request as Request,
      transactionId: json.data?.transactionId as string,
    };
  } catch (err) {
    console.error("[ApiClient] Error processing payment:", err);
    return { success: false, error: (err as Error).message };
  }
}



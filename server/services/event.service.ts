/**
 * Mehfil Event Service
 *
 * Encapsulates event queries, location privacy masking,
 * and host verification checks for event publishing.
 */

import { store } from "@/server/db/store";
import { validateEvent } from "@/lib/domain";
import type { Event } from "@/types/domain";

export class EventService {
  /**
   * List public events with location masking and optional city/category filters.
   */
  public static listEvents(filters?: { category?: string; city?: string }): Event[] {
    let list = store.getEvents();

    if (filters?.category && filters.category !== "All gatherings") {
      list = list.filter((e) => e.category.toLowerCase() === filters.category!.toLowerCase());
    }
    if (filters?.city) {
      list = list.filter((e) => e.city?.toLowerCase() === filters.city!.toLowerCase());
    }

    // Mask exact addresses for public feed listings (Privacy by design)
    return list.map((e) => ({
      ...e,
      address: "Exact address revealed to approved guests",
    }));
  }

  /**
   * Get an event by ID with conditional address unlocking.
   */
  public static getEventById(id: string, viewerUserId?: string): Event | undefined {
    const event = store.getEvent(id);
    if (!event) return undefined;

    // Check if viewer has access to unlock venue address
    const isHost = viewerUserId && event.host === viewerUserId;
    const isApprovedGuest = viewerUserId && store.getRequests(id).some(
      (r) => r.user === viewerUserId && r.status === "approved"
    );

    if (isHost || isApprovedGuest) {
      return event; // Full details with exact address
    }

    return {
      ...event,
      address: "Exact venue address hidden until your place is confirmed",
    };
  }

  /**
   * Create an event — strictly enforces Host KYC verification.
   */
  public static createEvent(eventData: Event): { success: boolean; event?: Event; error?: string } {
    const hostProfile = store.getProfile(eventData.host);
    if (!hostProfile || !hostProfile.hostVerified) {
      return {
        success: false,
        error: "Host trust verification required. Verify your Aadhaar or PAN before creating an event.",
      };
    }

    try {
      validateEvent(eventData);
      store.addEvent(eventData);
      return { success: true, event: eventData };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  }
}

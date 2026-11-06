/**
 * Mehfil Event Service
 *
 * Encapsulates event queries, location privacy masking,
 * and host verification checks for event publishing against the Database.
 */

import { store } from "@/server/db/store";
import { DatabaseRepository } from "@/server/db/supabase-repo";
import { validateEvent } from "@/lib/domain";
import type { Event } from "@/types/domain";

export class EventService {
  /**
   * List public events with location masking and optional city/category filters (Async with Supabase).
   */
  public static async listEventsAsync(filters?: { category?: string; city?: string }): Promise<Event[]> {
    const list = await DatabaseRepository.getAllEvents(filters);
    return list.map((e) => ({
      ...e,
      address: "Exact address revealed to approved guests",
    }));
  }

  /**
   * Synchronous fallback list of public events with location masking.
   */
  public static listEvents(filters?: { category?: string; city?: string }): Event[] {
    let list = store.getEvents();

    if (filters?.category && filters.category !== "All gatherings") {
      list = list.filter((e) => e.category.toLowerCase() === filters.category!.toLowerCase());
    }
    if (filters?.city) {
      list = list.filter((e) => e.city?.toLowerCase() === filters.city!.toLowerCase());
    }

    return list.map((e) => ({
      ...e,
      address: "Exact address revealed to approved guests",
    }));
  }

  /**
   * Get an event by ID with conditional address unlocking.
   */
  public static async getEventByIdAsync(id: string, viewerUserId?: string): Promise<Event | undefined> {
    const event = await DatabaseRepository.getEventById(id);
    if (!event) return undefined;

    const requests = await DatabaseRepository.getAllRequests(id);
    const isHost = viewerUserId && event.host === viewerUserId;
    const isApprovedGuest = viewerUserId && requests.some(
      (r) => r.user === viewerUserId && r.status === "approved"
    );

    if (isHost || isApprovedGuest) {
      return event;
    }

    return {
      ...event,
      address: "Exact venue address hidden until your place is confirmed",
    };
  }

  public static getEventById(id: string, viewerUserId?: string): Event | undefined {
    const event = store.getEvent(id);
    if (!event) return undefined;

    const isHost = viewerUserId && event.host === viewerUserId;
    const isApprovedGuest = viewerUserId && store.getRequests(id).some(
      (r) => r.user === viewerUserId && r.status === "approved"
    );

    if (isHost || isApprovedGuest) {
      return event;
    }

    return {
      ...event,
      address: "Exact venue address hidden until your place is confirmed",
    };
  }

  /**
   * Create an event — strictly enforces Host KYC verification and persists to Database.
   */
  public static async createEventAsync(
    eventData: Event
  ): Promise<{ success: boolean; event?: Event; error?: string }> {
    const hostProfile = store.getProfile(eventData.host);
    if (!hostProfile || !hostProfile.hostVerified) {
      return {
        success: false,
        error: "Host trust verification required. Verify your Aadhaar or PAN before creating an event.",
      };
    }

    try {
      validateEvent(eventData);
      const saved = await DatabaseRepository.saveEvent(eventData);
      return { success: true, event: saved };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  }

  public static createEvent(
    eventData: Event
  ): { success: boolean; event?: Event; error?: string } {
    const hostProfile = store.getProfile(eventData.host);
    if (!hostProfile || !hostProfile.hostVerified) {
      return {
        success: false,
        error: "Host trust verification required. Verify your Aadhaar or PAN before creating an event.",
      };
    }

    try {
      validateEvent(eventData);
      DatabaseRepository.saveEvent(eventData);
      return { success: true, event: eventData };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  }
}

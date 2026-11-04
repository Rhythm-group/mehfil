import type { Event, State } from "@/types";
import { validateEvent, createEvent, seed } from "@/lib/domain";

/**
 * Event Service
 *
 * Encapsulates all event business logic for API routes & Server Actions.
 */
export class EventService {
  /**
   * Get all active gatherings with optional filters.
   */
  public static listEvents(
    state: State,
    filters?: { category?: string; city?: string },
  ): Event[] {
    let list = state.events;
    if (filters?.category && filters.category !== "All gatherings") {
      list = list.filter((e) => e.category === filters.category);
    }
    if (filters?.city) {
      list = list.filter((e) => e.city?.toLowerCase() === filters.city?.toLowerCase());
    }
    return list;
  }

  /**
   * Retrieve a single gathering by its ID.
   */
  public static getEventById(state: State, id: string): Event | undefined {
    return state.events.find((e) => e.id === id);
  }

  /**
   * Validate and persist a new gathering.
   */
  public static addEvent(state: State, newEvent: Event): State {
    validateEvent(newEvent);
    return createEvent(state, newEvent);
  }

  /**
   * Retrieve seed events for development and fallbacks.
   */
  public static getSeedEvents(): Event[] {
    return seed.events;
  }
}

/**
 * Unified Database Repository
 *
 * Bridges Mehfil backend services with Supabase PostgreSQL tables.
 * When Supabase credentials are configured in .env.local, operations run directly
 * against Supabase and mirror to memory. When unconfigured, runs on local store.
 */

import { db } from "./client";
import { store } from "./store";
import {
  dbEventToDomain,
  domainEventToDbInsert,
  dbRequestToDomain,
  domainRequestToDbInsert,
  dbMessageToDomain,
  domainMessageToDbInsert,
  dbReviewToDomain,
  domainReviewToDbInsert,
  dbReportToDomain,
  domainReportToDbInsert,
} from "./mappers";
import type { Event, Request, Message, Review, Report, State } from "@/types/domain";

export class DatabaseRepository {
  // ==========================================
  // STATE
  // ==========================================
  public static async getFullState(): Promise<State> {
    const events = await this.getAllEvents();
    const requests = await this.getAllRequests();
    const messages = await this.getAllMessages();
    const reviews = await this.getAllReviews();
    const reports = await this.getAllReports();

    return {
      events,
      requests,
      messages,
      reviews,
      reports,
    };
  }

  // ==========================================
  // EVENTS
  // ==========================================
  public static async getAllEvents(filters?: { category?: string; city?: string }): Promise<Event[]> {
    const supabase = db.getAdmin() || db.getClient();
    if (supabase) {
      try {
        let query = supabase.from("events").select("*").order("date", { ascending: true });
        if (filters?.category && filters.category !== "All gatherings") {
          query = query.ilike("category", filters.category);
        }
        if (filters?.city) {
          query = query.ilike("city", filters.city);
        }

        const { data, error } = await query;
        if (!error && data && data.length > 0) {
          const events = data.map(dbEventToDomain);
          // Sync in-memory store
          store.state.events = events;
          return events;
        }
      } catch (err) {
        console.warn("[DatabaseRepository] Supabase query failed, using store fallback:", err);
      }
    }

    // Fallback to store
    let list = store.getEvents();
    if (filters?.category && filters.category !== "All gatherings") {
      list = list.filter((e) => e.category.toLowerCase() === filters.category!.toLowerCase());
    }
    if (filters?.city) {
      list = list.filter((e) => e.city?.toLowerCase() === filters.city!.toLowerCase());
    }
    return list;
  }

  public static async getEventById(id: string): Promise<Event | undefined> {
    const supabase = db.getAdmin() || db.getClient();
    if (supabase) {
      try {
        const { data, error } = await supabase.from("events").select("*").eq("id", id).maybeSingle();
        if (!error && data) {
          return dbEventToDomain(data);
        }
      } catch (err) {
        console.warn("[DatabaseRepository] Supabase getEventById failed, using store:", err);
      }
    }
    return store.getEvent(id);
  }

  public static async saveEvent(event: Event): Promise<Event> {
    const supabase = db.getAdmin() || db.getClient();
    if (supabase) {
      try {
        const row = domainEventToDbInsert(event);
        const { error } = await supabase.from("events").upsert(row as any);
        if (error) {
          console.error("[DatabaseRepository] Error inserting event to Supabase:", error);
        }
      } catch (err) {
        console.error("[DatabaseRepository] Failed to save event to Supabase:", err);
      }
    }

    // Always update local store
    store.addEvent(event);
    return event;
  }

  // ==========================================
  // REQUESTS & PASSES
  // ==========================================
  public static async getAllRequests(eventId?: string): Promise<Request[]> {
    const supabase = db.getAdmin() || db.getClient();
    if (supabase) {
      try {
        let query = supabase.from("requests").select("*");
        if (eventId) {
          query = query.eq("event_id", eventId);
        }
        const { data, error } = await query;
        if (!error && data) {
          const mapped = data.map(dbRequestToDomain);
          if (!eventId) store.state.requests = mapped;
          return mapped;
        }
      } catch (err) {
        console.warn("[DatabaseRepository] Supabase requests query failed:", err);
      }
    }
    return store.getRequests(eventId);
  }

  public static async saveRequest(req: Request): Promise<Request> {
    const supabase = db.getAdmin() || db.getClient();
    if (supabase) {
      try {
        const row = domainRequestToDbInsert(req);
        const { error } = await supabase.from("requests").upsert(row as any);
        if (error) console.error("[DatabaseRepository] Error saving request to Supabase:", error);
      } catch (err) {
        console.error("[DatabaseRepository] Failed to save request to Supabase:", err);
      }
    }

    const existing = store.getRequest(req.id);
    if (existing) {
      store.updateRequest(req.id, req);
    } else {
      store.addRequest(req);
    }
    return req;
  }

  public static async updateRequestStatus(
    id: string,
    status: Request["status"]
  ): Promise<Request | undefined> {
    const supabase = db.getAdmin() || db.getClient();
    if (supabase) {
      try {
        await (supabase.from("requests") as any).update({ status }).eq("id", id);
      } catch (err) {
        console.error("[DatabaseRepository] Failed to update request status in Supabase:", err);
      }
    }
    return store.updateRequest(id, { status });
  }

  // ==========================================
  // MESSAGES
  // ==========================================
  public static async getAllMessages(eventId?: string): Promise<Message[]> {
    const supabase = db.getAdmin() || db.getClient();
    if (supabase) {
      try {
        let query = supabase.from("messages").select("*").order("created_at", { ascending: true });
        if (eventId) query = query.eq("event_id", eventId);
        const { data, error } = await query;
        if (!error && data) {
          return data.map(dbMessageToDomain);
        }
      } catch (err) {
        console.warn("[DatabaseRepository] Supabase messages query failed:", err);
      }
    }
    if (eventId) {
      return store.state.messages.filter((m) => m.eventId === eventId);
    }
    return store.state.messages;
  }

  public static async saveMessage(msg: Message): Promise<Message> {
    const supabase = db.getAdmin() || db.getClient();
    if (supabase) {
      try {
        const row = domainMessageToDbInsert(msg);
        await supabase.from("messages").insert(row as any);
      } catch (err) {
        console.error("[DatabaseRepository] Failed to save message to Supabase:", err);
      }
    }
    store.state.messages.push(msg);
    return msg;
  }

  // ==========================================
  // REVIEWS & REPORTS
  // ==========================================
  public static async getAllReviews(eventId?: string): Promise<Review[]> {
    const supabase = db.getAdmin() || db.getClient();
    if (supabase) {
      try {
        let query = supabase.from("reviews").select("*");
        if (eventId) query = query.eq("event_id", eventId);
        const { data, error } = await query;
        if (!error && data) return data.map(dbReviewToDomain);
      } catch (err) {
        console.warn("[DatabaseRepository] Supabase reviews query failed:", err);
      }
    }
    if (eventId) {
      return store.state.reviews.filter((r) => r.eventId === eventId);
    }
    return store.state.reviews;
  }

  public static async saveReview(rev: Review): Promise<Review> {
    const supabase = db.getAdmin() || db.getClient();
    if (supabase) {
      try {
        const row = domainReviewToDbInsert(rev);
        await supabase.from("reviews").insert(row as any);
      } catch (err) {
        console.error("[DatabaseRepository] Failed to save review to Supabase:", err);
      }
    }
    store.state.reviews.push(rev);
    return rev;
  }

  public static async getAllReports(): Promise<Report[]> {
    const supabase = db.getAdmin() || db.getClient();
    if (supabase) {
      try {
        const { data, error } = await supabase.from("reports").select("*");
        if (!error && data) return data.map(dbReportToDomain);
      } catch (err) {
        console.warn("[DatabaseRepository] Supabase reports query failed:", err);
      }
    }
    return store.state.reports;
  }

  public static async saveReport(rep: Report): Promise<Report> {
    const supabase = db.getAdmin() || db.getClient();
    if (supabase) {
      try {
        const row = domainReportToDbInsert(rep);
        await supabase.from("reports").insert(row as any);
      } catch (err) {
        console.error("[DatabaseRepository] Failed to save report to Supabase:", err);
      }
    }
    store.state.reports.push(rep);
    return rep;
  }
}

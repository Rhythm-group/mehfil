/**
 * Mehfil Dynamic Gender Ratio & Quota Engine
 *
 * Implements atomic slot reservation, 50:50 parity, custom caps,
 * and automated FIFO gender-bucketed waitlist promotion.
 */

import { store } from "@/server/db/store";
import { DatabaseRepository } from "@/server/db/supabase-repo";
import type { Event, Request } from "@/types/domain";
import type { Gender } from "@/types/conditions";

export interface QuotaBreakdown {
  totalCapacity: number;
  totalTaken: number;
  availableSpots: number;
  ratioMode: "unrestricted" | "balanced_parity" | "custom_caps";
  male: { cap: number; taken: number; remaining: number; waitlistCount: number };
  female: { cap: number; taken: number; remaining: number; waitlistCount: number };
  other: { cap: number; taken: number; remaining: number; waitlistCount: number };
}

export interface ReservationResult {
  status: "confirmed" | "waitlisted" | "pending_approval" | "rejected";
  ticketCode?: string;
  qrToken?: string;
  waitlistPosition?: number;
  message: string;
}

export class QuotaService {
  /**
   * Calculate live quota statistics for an event.
   */
  public static getQuotaBreakdown(event: Event): QuotaBreakdown {
    const requests = store.getRequests(event.id);
    const confirmed = requests.filter((r) => r.status === "approved");
    const waitlisted = requests.filter((r) => r.status === "waitlisted");

    const totalCapacity = event.capacity;
    const ratioMode = event.ratioMode || "unrestricted";

    let maleCap = totalCapacity;
    let femaleCap = totalCapacity;
    let otherCap = totalCapacity;

    if (ratioMode === "balanced_parity") {
      maleCap = Math.floor(totalCapacity / 2);
      femaleCap = Math.floor(totalCapacity / 2);
      otherCap = totalCapacity - (maleCap + femaleCap);
    } else if (ratioMode === "custom_caps") {
      maleCap = event.maleCap ?? Math.floor(totalCapacity / 2);
      femaleCap = event.femaleCap ?? Math.floor(totalCapacity / 2);
      otherCap = event.otherCap ?? 0;
    }

    const maleTaken = confirmed.filter((r) => r.gender === "male").length;
    const femaleTaken = confirmed.filter((r) => r.gender === "female").length;
    const otherTaken = confirmed.filter((r) => r.gender !== "male" && r.gender !== "female").length;

    const maleWaitlist = waitlisted.filter((r) => r.gender === "male").length;
    const femaleWaitlist = waitlisted.filter((r) => r.gender === "female").length;
    const otherWaitlist = waitlisted.filter((r) => r.gender !== "male" && r.gender !== "female").length;

    return {
      totalCapacity,
      totalTaken: confirmed.length,
      availableSpots: Math.max(0, totalCapacity - confirmed.length),
      ratioMode,
      male: {
        cap: maleCap,
        taken: maleTaken,
        remaining: Math.max(0, maleCap - maleTaken),
        waitlistCount: maleWaitlist,
      },
      female: {
        cap: femaleCap,
        taken: femaleTaken,
        remaining: Math.max(0, femaleCap - femaleTaken),
        waitlistCount: femaleWaitlist,
      },
      other: {
        cap: otherCap,
        taken: otherTaken,
        remaining: Math.max(0, otherCap - otherTaken),
        waitlistCount: otherWaitlist,
      },
    };
  }

  /**
   * Atomic slot reservation with gender quota checking.
   */
  public static reserveSlot(
    event: Event,
    userId: string,
    gender: Gender = "prefer_not_to_say",
    note: string = "",
  ): ReservationResult {
    const existing = store.getUserEventRequest(event.id, userId);
    if (existing && existing.status !== "cancelled") {
      return {
        status: existing.status === "waitlisted" ? "waitlisted" : "confirmed",
        ticketCode: existing.ticketCode,
        qrToken: existing.token,
        message: "You already have an active request or ticket for this gathering.",
      };
    }

    const quota = this.getQuotaBreakdown(event);

    // 1. Check if event is fully saturated across all buckets
    if (quota.totalTaken >= quota.totalCapacity) {
      return this.enqueueWaitlist(event, userId, gender, note, "Gathering is at full capacity.");
    }

    // 2. Check gender quota constraints
    if (quota.ratioMode !== "unrestricted") {
      let bucketRemaining = 0;
      if (gender === "male") bucketRemaining = quota.male.remaining;
      else if (gender === "female") bucketRemaining = quota.female.remaining;
      else bucketRemaining = quota.other.remaining;

      if (bucketRemaining <= 0) {
        return this.enqueueWaitlist(
          event,
          userId,
          gender,
          note,
          `${gender === "female" ? "Female" : gender === "male" ? "Male" : "Open"} quota is full. Placed on priority waitlist.`,
        );
      }
    }

    // 3. Quota available — Handle Host Review vs Instant Join
    const isApprovalMode = event.joinMode === "approval";
    const ticketCode = `MF-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
    const token = crypto.randomUUID();

    const request: Request = {
      id: crypto.randomUUID(),
      eventId: event.id,
      user: userId,
      note,
      status: isApprovalMode ? "pending" : "approved",
      token,
      ticketCode,
      checkedIn: false,
      gender,
    };

    store.addRequest(request);
    DatabaseRepository.saveRequest(request);

    if (isApprovalMode) {
      return {
        status: "pending_approval",
        message: "Join request sent. The host will review your profile and note.",
      };
    }

    return {
      status: "confirmed",
      ticketCode,
      qrToken: token,
      message: "Spot confirmed! Your entry pass is ready.",
    };
  }

  /**
   * Enqueue a user into the FIFO waitlist.
   */
  private static enqueueWaitlist(
    event: Event,
    userId: string,
    gender: Gender,
    note: string,
    message: string,
  ): ReservationResult {
    const waitlisted = store
      .getRequests(event.id)
      .filter((r) => r.status === "waitlisted" && r.gender === gender);

    const position = waitlisted.length + 1;
    const request: Request = {
      id: crypto.randomUUID(),
      eventId: event.id,
      user: userId,
      note,
      status: "waitlisted",
      token: crypto.randomUUID(),
      checkedIn: false,
      gender,
      waitlistedAt: new Date().toISOString(),
    };

    store.addRequest(request);
    DatabaseRepository.saveRequest(request);

    return {
      status: "waitlisted",
      waitlistPosition: position,
      message: `${message} You are #${position} on the waitlist.`,
    };
  }

  /**
   * Cancel an RSVP and trigger automated FIFO waitlist promotion.
   */
  public static cancelSlot(eventId: string, userId: string): { cancelled: boolean; promotedUser?: string } {
    const existing = store.getUserEventRequest(eventId, userId);
    if (!existing || existing.status === "cancelled") {
      return { cancelled: false };
    }

    const wasApproved = existing.status === "approved";
    store.updateRequest(existing.id, { status: "cancelled" });
    DatabaseRepository.updateRequestStatus(existing.id, "cancelled");

    // If an approved spot was released, promote the first matching waitlisted candidate
    if (wasApproved) {
      const waitlist = store
        .getRequests(eventId)
        .filter((r) => r.status === "waitlisted")
        .sort((a, b) => (a.waitlistedAt || "").localeCompare(b.waitlistedAt || ""));

      // Match candidate by released gender bucket
      const candidate = waitlist.find((r) => r.gender === existing.gender) || waitlist[0];

      if (candidate) {
        store.updateRequest(candidate.id, {
          status: "approved",
          ticketCode: `MF-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
        });
        DatabaseRepository.updateRequestStatus(candidate.id, "approved");
        return { cancelled: true, promotedUser: candidate.user };
      }
    }

    return { cancelled: true };
  }
}


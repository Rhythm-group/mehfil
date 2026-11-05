/**
 * Mehfil Central Backend Data Store
 *
 * Implements an in-memory/JSON store with thread-safe atomic operations.
 * Seeds with initial data and provides the foundation for PostgreSQL/Redis adapters.
 */

import { seed } from "@/lib/domain";
import { initialAuth } from "@/lib/auth";
import type { Event, Request, State } from "@/types/domain";
import type { DemoProfile } from "@/types/auth";

export interface HostVerificationRecord {
  id: string;
  userId: string;
  documentType: "aadhaar" | "pan";
  idMasked: string;
  idHash: string;
  fullName: string;
  verifiedAt: string;
}

class BackendStore {
  private static instance: BackendStore;
  
  public state: State;
  public profiles: DemoProfile[];
  public verifications: HostVerificationRecord[];

  private constructor() {
    this.state = structuredClone(seed);
    this.profiles = structuredClone(initialAuth.profiles);
    this.verifications = [];
  }

  public static getInstance(): BackendStore {
    if (!BackendStore.instance) {
      BackendStore.instance = new BackendStore();
    }
    return BackendStore.instance;
  }

  // Event queries & mutations
  public getEvents(): Event[] {
    return this.state.events;
  }

  public getEvent(id: string): Event | undefined {
    return this.state.events.find((e) => e.id === id);
  }

  public addEvent(event: Event): void {
    this.state.events.unshift(event);
  }

  // Request & Quota queries & mutations
  public getRequests(eventId?: string): Request[] {
    if (eventId) {
      return this.state.requests.filter((r) => r.eventId === eventId);
    }
    return this.state.requests;
  }

  public getRequest(id: string): Request | undefined {
    return this.state.requests.find((r) => r.id === id);
  }

  public getUserEventRequest(eventId: string, userId: string): Request | undefined {
    return this.state.requests.find((r) => r.eventId === eventId && r.user === userId);
  }

  public addRequest(request: Request): void {
    this.state.requests.push(request);
  }

  public updateRequest(id: string, updates: Partial<Request>): Request | undefined {
    const req = this.state.requests.find((r) => r.id === id);
    if (req) {
      Object.assign(req, updates);
    }
    return req;
  }

  // User Profile queries & mutations
  public getProfiles(): DemoProfile[] {
    return this.profiles;
  }

  public getProfile(id: string): DemoProfile | undefined {
    return this.profiles.find((p) => p.id === id);
  }

  public getProfileByPhone(phone: string): DemoProfile | undefined {
    return this.profiles.find((p) => p.phone === phone);
  }

  public saveProfile(profile: DemoProfile): void {
    const idx = this.profiles.findIndex((p) => p.id === profile.id || p.phone === profile.phone);
    if (idx >= 0) {
      this.profiles[idx] = { ...this.profiles[idx], ...profile };
    } else {
      this.profiles.push(profile);
    }
  }

  // Host Verification Record
  public addVerification(v: HostVerificationRecord): void {
    this.verifications.push(v);
  }
}

export const store = BackendStore.getInstance();


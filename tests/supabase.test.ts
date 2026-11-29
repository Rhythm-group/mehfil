import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { isSupabaseConfigured, createSupabaseBrowserClient } from "../lib/supabase/client";
import { isSupabaseServerConfigured, getSupabaseServerClient, getSupabaseAdminClient } from "../lib/supabase/server";
import { db } from "../server/db/client";
import type { Database, Tables } from "../types/supabase";

describe("Supabase Integration Suite", () => {
  test("Supabase client handles placeholder credentials safely without crashing", () => {
    // Current environment has placeholder credentials
    assert.strictEqual(typeof isSupabaseConfigured(), "boolean");
    assert.strictEqual(typeof isSupabaseServerConfigured(), "boolean");

    // Placeholder credentials should be identified as not yet configured
    assert.strictEqual(isSupabaseConfigured(), false);
    assert.strictEqual(isSupabaseServerConfigured(), false);

    // Browser and Server clients return null or fallback cleanly when not configured
    const browserClient = createSupabaseBrowserClient();
    assert.strictEqual(browserClient, null);

    const serverClient = getSupabaseServerClient();
    assert.strictEqual(serverClient, null);

    const adminClient = getSupabaseAdminClient();
    assert.strictEqual(adminClient, null);
  });

  test("DatabaseClient abstraction initializes and reports readiness", () => {
    assert.ok(db, "DatabaseClient singleton must exist");
    assert.strictEqual(typeof db.connect, "function");
    assert.strictEqual(typeof db.isReady, "function");
    assert.strictEqual(typeof db.getAdmin, "function");
    assert.strictEqual(typeof db.getClient, "function");
  });

  test("Supabase schema types match domain models structure", () => {
    // Verify TypeScript type contracts with mock data
    type UserRow = Tables<"users">;
    type EventRow = Tables<"events">;
    type RequestRow = Tables<"requests">;
    type VerificationRow = Tables<"host_verifications">;

    const mockUser: UserRow = {
      id: "usr_test_123",
      phone: "9876543210",
      name: "Kabir",
      email: "kabir@example.com",
      dob: "1998-05-12",
      verified: true,
      host_verified: true,
      avatar_url: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    assert.strictEqual(mockUser.phone, "9876543210");

    const mockEvent: EventRow = {
      id: "pune-chai-circle",
      title: "Chai and Poetry",
      category: "Outdoors",
      area: "FC Road",
      city: "Pune",
      latitude: 18.5204,
      longitude: 73.8567,
      photo_url: null,
      date: "2026-11-10",
      time: "17:00",
      end_time: "19:00",
      capacity: 8,
      host_id: mockUser.id,
      description: "Cozy reading and cutting chai.",
      rules: "No loud speakers.",
      address: "Cafe Goodluck corner, FC Road, Pune",
      color: "orange",
      symbol: "sun",
      adults_only: false,
      min_age: null,
      students_only: false,
      women_only: false,
      profile_required: true,
      friends_welcome: true,
      join_note: "What is your favorite book?",
      join_mode: "approval",
      price_inr: 100,
      includes: "Two cups of chai and bun maska",
      status: "published",
      created_at: new Date().toISOString(),
    };
    assert.strictEqual(mockEvent.capacity, 8);

    const mockRequest: RequestRow = {
      id: "req_test_1",
      event_id: mockEvent.id,
      user_id: mockUser.id,
      note: "Would love to share a nazm.",
      status: "approved",
      token: "tok_secret_qr_999",
      ticket_code: "MF-TEST",
      checked_in: false,
      checked_in_at: null,
      payment_status: "pay-at-venue",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    assert.strictEqual(mockRequest.status, "approved");

    const mockVerification: VerificationRow = {
      id: "ver_test_1",
      user_id: mockUser.id,
      document_type: "aadhaar",
      id_masked: "XXXX-XXXX-1234",
      id_hash: "sha256_mock_hash",
      full_name: "Kabir Sharma",
      verified_at: new Date().toISOString(),
    };
    assert.strictEqual(mockVerification.document_type, "aadhaar");
  });

  test("Database repository serves 10 events across all categories", async () => {
    const { DatabaseRepository } = await import("../server/db/supabase-repo");
    const events = await DatabaseRepository.getAllEvents();
    assert.strictEqual(events.length, 10, "Database must contain exactly 10 initial events");

    const categories = new Set(events.map((e) => e.category));
    assert.ok(categories.has("Board games"), "Missing Board games");
    assert.ok(categories.has("Music"), "Missing Music");
    assert.ok(categories.has("Outdoors"), "Missing Outdoors");
    assert.ok(categories.has("Study & coding"), "Missing Study & coding");
    assert.ok(categories.has("Sports"), "Missing Sports");
    assert.ok(categories.has("Chess"), "Missing Chess");
  });
});


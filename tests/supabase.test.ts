import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { isSupabaseConfigured, createSupabaseBrowserClient } from "../lib/supabase/client";
import { isSupabaseServerConfigured, getSupabaseServerClient, getSupabaseAdminClient } from "../lib/supabase/server";
import type { Tables } from "../types/supabase";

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
      payment_mode: "venue",
      includes: "Two cups of chai and bun maska",
      status: "published",
      meeting_point: null,
      questions: [],
      messages_deleted_at: null,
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
      payment_status: "due",
      payment_amount: 300,
      payment_requested_at: "2026-12-26T10:00:00Z",
      payment_due_at: "2026-12-27T10:00:00Z",
      payment_ref: null,
      payment_sent_at: null,
      payment_received_at: null,
      payment_refunded_at: null,
      payment_online: null,
      payment_charge_paise: null,
      payment_fee_paise: null,
      payment_link_id: null,
      payment_link_url: null,
      payment_link_seq: 0,
      payment_link_claimed_at: null,
      payment_link_cancelled_at: null,
      gateway_account_id: null,
      gateway_payment_id: null,
      refund_amount_paise: null,
      gateway_refund_id: null,
      refund_requested_at: null,
      refund_error: null,
      answers: [],
      seats: 1,
      companion_of: null,
      friend_token: null,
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

});


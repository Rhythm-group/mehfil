/**
 * Supabase Database TypeScript Definitions for Mehfil
 *
 * Generated and aligned with the PostgreSQL schema in supabase/migrations/20261106_init.sql
 */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
      users: {
        Row: {
          id: string;
          phone: string;
          name: string;
          email: string;
          dob: string | null;
          verified: boolean;
          host_verified: boolean;
          avatar_url: string | null;
          created_at: string;
          updated_at: string;
          /** Social profile usernames (migration 18). */
          social_instagram?: string | null;
          social_snapchat?: string | null;
          social_linkedin?: string | null;
          social_x?: string | null;
        };
        Insert: {
          id?: string;
          phone: string;
          name: string;
          email: string;
          dob?: string | null;
          verified?: boolean;
          host_verified?: boolean;
          avatar_url?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          phone?: string;
          name?: string;
          email?: string;
          dob?: string | null;
          verified?: boolean;
          host_verified?: boolean;
          avatar_url?: string | null;
          created_at?: string;
          updated_at?: string;
        };
      };
      events: {
        Row: {
          id: string;
          title: string;
          category: string;
          area: string;
          city: string;
          latitude: number | null;
          longitude: number | null;
          photo_url: string | null;
          date: string;
          time: string;
          end_time: string;
          capacity: number;
          host_id: string;
          description: string;
          rules: string | null;
          address: string;
          color: string;
          symbol: string;
          adults_only: boolean;
          min_age: number | null;
          students_only: boolean;
          women_only: boolean;
          profile_required: boolean;
          friends_welcome: boolean;
          join_note: string | null;
          join_mode: string;
          price_inr: number | null;
          payment_mode: "venue" | "online" | "deposit" | null;
          includes: string | null;
          status: "published" | "cancelled";
          meeting_point: string | null;
          questions: string[];
          messages_deleted_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          title: string;
          category: string;
          area: string;
          city: string;
          latitude?: number | null;
          longitude?: number | null;
          photo_url?: string | null;
          date: string;
          time: string;
          end_time: string;
          capacity: number;
          host_id: string;
          description: string;
          rules?: string | null;
          address: string;
          color?: string;
          symbol?: string;
          adults_only?: boolean;
          min_age?: number | null;
          students_only?: boolean;
          women_only?: boolean;
          profile_required?: boolean;
          friends_welcome?: boolean;
          join_note?: string | null;
          join_mode?: string;
          price_inr?: number | null;
          payment_mode?: "venue" | "online" | "deposit" | null;
          includes?: string | null;
          status?: "published" | "cancelled";
          meeting_point?: string | null;
          questions?: string[];
          created_at?: string;
        };
        Update: {
          id?: string;
          title?: string;
          category?: string;
          area?: string;
          city?: string;
          latitude?: number | null;
          longitude?: number | null;
          photo_url?: string | null;
          date?: string;
          time?: string;
          end_time?: string;
          capacity?: number;
          host_id?: string;
          description?: string;
          rules?: string | null;
          address?: string;
          color?: string;
          symbol?: string;
          adults_only?: boolean;
          min_age?: number | null;
          students_only?: boolean;
          women_only?: boolean;
          profile_required?: boolean;
          friends_welcome?: boolean;
          join_note?: string | null;
          join_mode?: string;
          price_inr?: number | null;
          payment_mode?: "venue" | "online" | "deposit" | null;
          includes?: string | null;
          status?: "published" | "cancelled";
          meeting_point?: string | null;
          questions?: string[];
          created_at?: string;
        };
      };
      requests: {
        Row: {
          id: string;
          event_id: string;
          user_id: string;
          note: string;
          status: "pending" | "approved" | "waitlisted" | "declined" | "removed" | "cancelled";
          token: string;
          ticket_code: string | null;
          checked_in: boolean;
          checked_in_at: string | null;
          payment_status: "pay-at-venue" | "paid" | "due" | "sent" | "received" | "refund_due" | "refund_pending" | "refunded" | "refund_failed" | "expired" | "void" | null;
          /** Paying the host by UPI (migration 17). */
          payment_amount: number | null;
          payment_requested_at: string | null;
          payment_due_at: string | null;
          payment_ref: string | null;
          payment_sent_at: string | null;
          payment_received_at: string | null;
          payment_refunded_at: string | null;
          /** Razorpay (migration 20). */
          payment_online: number | null;
          payment_charge_paise: number | null;
          payment_fee_paise: number | null;
          payment_link_id: string | null;
          payment_link_url: string | null;
          payment_link_seq: number;
          payment_link_claimed_at: string | null;
          payment_link_cancelled_at: string | null;
          gateway_account_id: string | null;
          gateway_payment_id: string | null;
          refund_amount_paise: number | null;
          gateway_refund_id: string | null;
          refund_requested_at: string | null;
          refund_error: string | null;
          answers: string[];
          /** Places held: 2 for a guest bringing a friend, 0 for the friend's own request. */
          seats: number;
          companion_of: string | null;
          friend_token: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          event_id: string;
          user_id: string;
          note?: string;
          status?: "pending" | "approved" | "waitlisted" | "declined" | "removed" | "cancelled";
          token?: string;
          ticket_code?: string | null;
          checked_in?: boolean;
          checked_in_at?: string | null;
          payment_status?: "pay-at-venue" | "paid" | "due" | "sent" | "received" | "refund_due" | "refund_pending" | "refunded" | "refund_failed" | "expired" | "void" | null;
          answers?: string[];
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          event_id?: string;
          user_id?: string;
          note?: string;
          status?: "pending" | "approved" | "waitlisted" | "declined" | "removed" | "cancelled";
          token?: string;
          ticket_code?: string | null;
          checked_in?: boolean;
          checked_in_at?: string | null;
          payment_status?: "pay-at-venue" | "paid" | "due" | "sent" | "received" | "refund_due" | "refund_pending" | "refunded" | "refund_failed" | "expired" | "void" | null;
          answers?: string[];
          created_at?: string;
          updated_at?: string;
        };
      };
      host_gateway_accounts: {
        Row: { user_id: string; provider: "razorpay"; account_id: string; access_token_enc: string; refresh_token_enc: string; public_token: string | null; mode: "test" | "live"; expires_at: string; refresh_expires_at: string; refreshing_at: string | null; status: "connected" | "revoked"; connected_at: string; updated_at: string };
        Insert: { user_id: string; provider?: "razorpay"; account_id: string; access_token_enc: string; refresh_token_enc: string; public_token?: string | null; mode: "test" | "live"; expires_at: string; refresh_expires_at: string; refreshing_at?: string | null; status?: "connected" | "revoked"; connected_at?: string; updated_at?: string };
        Update: Partial<{ user_id: string; provider: "razorpay"; account_id: string; access_token_enc: string; refresh_token_enc: string; public_token: string | null; mode: "test" | "live"; expires_at: string; refresh_expires_at: string; refreshing_at: string | null; status: "connected" | "revoked"; connected_at: string; updated_at: string }>;
      };
      gateway_events: {
        Row: { event_id: string; event: string; received_at: string };
        Insert: { event_id: string; event: string; received_at?: string };
        Update: Partial<{ event_id: string; event: string; received_at: string }>;
      };
      host_verifications: {
        Row: {
          id: string;
          user_id: string;
          document_type: "aadhaar" | "pan";
          id_masked: string;
          id_hash: string;
          full_name: string;
          verified_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          document_type: "aadhaar" | "pan";
          id_masked: string;
          id_hash: string;
          full_name: string;
          verified_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          document_type?: "aadhaar" | "pan";
          id_masked?: string;
          id_hash?: string;
          full_name?: string;
          verified_at?: string;
        };
      };
      messages: {
        Row: {
          id: string;
          event_id: string;
          user_id: string;
          text: string;
          created_at: string;
          updated_at: string;
          pinned_at: string | null;
          deleted_at: string | null;
          deleted_by: string | null;
        };
        Insert: {
          id?: string;
          event_id: string;
          user_id: string;
          text: string;
          created_at?: string;
          updated_at?: string;
          pinned_at?: string | null;
          deleted_at?: string | null;
          deleted_by?: string | null;
        };
        Update: {
          id?: string;
          event_id?: string;
          user_id?: string;
          text?: string;
          created_at?: string;
        };
      };
      reviews: {
        Row: {
          id: string;
          event_id: string;
          from_user_id: string;
          to_user_id: string;
          rating: number;
          tags: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          event_id: string;
          from_user_id: string;
          to_user_id: string;
          rating: number;
          tags?: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          event_id?: string;
          from_user_id?: string;
          to_user_id?: string;
          rating?: number;
          tags?: Json;
          created_at?: string;
        };
      };
      reports: {
        Row: {
          id: string;
          event_id: string;
          user_id: string;
          reason: string;
          status: "pending" | "resolved" | "dismissed";
          created_at: string;
        };
        Insert: {
          id?: string;
          event_id: string;
          user_id: string;
          reason: string;
          status?: "pending" | "resolved" | "dismissed";
          created_at?: string;
        };
        Update: {
          id?: string;
          event_id?: string;
          user_id?: string;
          reason?: string;
          status?: "pending" | "resolved" | "dismissed";
          created_at?: string;
        };
      };
    };
  };
}

export type Tables<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Row"];
export type InsertTables<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Insert"];


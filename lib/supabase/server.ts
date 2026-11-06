/**
 * Supabase Server Client
 *
 * For Route Handlers (app/api/v1/*), Server Components, and backend services.
 * Uses SUPABASE_SERVICE_ROLE_KEY for privileged operations or anon key for guest operations.
 */

import { createClient, SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

export function isSupabaseServerConfigured(): boolean {
  return Boolean(
    supabaseUrl &&
      (supabaseServiceKey || supabaseAnonKey) &&
      !supabaseUrl.includes("your-project-id") &&
      !supabaseAnonKey?.includes("your-anon-key") &&
      !supabaseServiceKey?.includes("your-service-role-key")
  );
}

let serverClientInstance: SupabaseClient<Database> | null = null;
let adminClientInstance: SupabaseClient<Database> | null = null;

/**
 * Standard server client (respects RLS when passing user JWT or anon key)
 */
export function getSupabaseServerClient(): SupabaseClient<Database> | null {
  if (serverClientInstance) return serverClientInstance;
  if (!isSupabaseServerConfigured()) return null;

  serverClientInstance = createClient<Database>(
    supabaseUrl!,
    supabaseAnonKey!,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    }
  );

  return serverClientInstance;
}

/**
 * Admin server client with Service Role Key (bypasses RLS for secure backend services)
 */
export function getSupabaseAdminClient(): SupabaseClient<Database> | null {
  if (adminClientInstance) return adminClientInstance;
  if (!isSupabaseServerConfigured() || !supabaseServiceKey) return null;

  adminClientInstance = createClient<Database>(
    supabaseUrl!,
    supabaseServiceKey,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    }
  );

  return adminClientInstance;
}


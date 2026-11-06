/**
 * Database Client Abstraction for Mehfil
 *
 * Provides a unified access layer connected to Supabase PostgreSQL,
 * with automatic fallback to high-performance in-memory store in demo/offline mode.
 */

import {
  getSupabaseAdminClient,
  getSupabaseServerClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";
import type { Database } from "@/types/supabase";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface DbConfig {
  connectionString?: string;
  isServerless?: boolean;
}

export class DatabaseClient {
  private static instance: DatabaseClient;
  private connected: boolean = false;

  private constructor() {
    this.connected = isSupabaseServerConfigured();
  }

  public static getInstance(): DatabaseClient {
    if (!DatabaseClient.instance) {
      DatabaseClient.instance = new DatabaseClient();
    }
    return DatabaseClient.instance;
  }

  public async connect(): Promise<void> {
    this.connected = isSupabaseServerConfigured();
  }

  public isReady(): boolean {
    return this.connected;
  }

  /**
   * Returns Supabase Service Role client for admin/service operations, or null if unconfigured
   */
  public getAdmin(): SupabaseClient<Database> | null {
    return getSupabaseAdminClient();
  }

  /**
   * Returns standard Supabase server client (for authenticated user sessions)
   */
  public getClient(): SupabaseClient<Database> | null {
    return getSupabaseServerClient();
  }
}

export const db = DatabaseClient.getInstance();

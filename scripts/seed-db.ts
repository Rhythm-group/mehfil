/**
 * Mehfil Database Seeder Script
 *
 * Populates Supabase PostgreSQL database with initial gatherings,
 * verified hosts, sample requests, and circle messages.
 *
 * Usage:
 *   npx tsx scripts/seed-db.ts
 */

import { seed } from "../lib/domain";
import { initialAuth } from "../lib/auth";
import { getSupabaseAdminClient } from "../lib/supabase/server";
import {
  domainEventToDbInsert,
  domainRequestToDbInsert,
  domainMessageToDbInsert,
} from "../server/db/mappers";

async function main() {
  console.log("🌱 [Mehfil:DB-Seed] Starting database migration & seed...");

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    console.log(
      "⚠️ [Mehfil:DB-Seed] Supabase service role credentials not configured in .env.local."
    );
    console.log(
      "ℹ️  To seed your live Supabase project, set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY."
    );
    process.exit(0);
  }

  // 1. Seed Users (Profiles)
  console.log(`👤 Seeding ${initialAuth.profiles.length} profiles...`);
  for (const profile of initialAuth.profiles) {
    const { error } = await supabase.from("users").upsert({
      id: profile.id,
      phone: profile.phone,
      name: profile.name,
      email: profile.email,
      dob: profile.dob || null,
      verified: profile.verified,
      host_verified: profile.hostVerified,
    } as any);
    if (error) console.warn(`   Failed to seed profile ${profile.id}:`, error.message);
  }

  // 2. Seed Events
  console.log(`🎪 Seeding ${seed.events.length} gatherings...`);
  for (const event of seed.events) {
    const row = domainEventToDbInsert(event);
    const { error } = await supabase.from("events").upsert(row as any);
    if (error) console.warn(`   Failed to seed event ${event.id}:`, error.message);
  }

  // 3. Seed Requests
  console.log(`🎟️ Seeding ${seed.requests.length} requests/passes...`);
  for (const req of seed.requests) {
    const row = domainRequestToDbInsert(req);
    const { error } = await supabase.from("requests").upsert(row as any);
    if (error) console.warn(`   Failed to seed request ${req.id}:`, error.message);
  }

  // 4. Seed Messages
  console.log(`💬 Seeding ${seed.messages.length} messages...`);
  for (const msg of seed.messages) {
    const row = domainMessageToDbInsert(msg);
    const { error } = await supabase.from("messages").upsert(row as any);
    if (error) console.warn(`   Failed to seed message ${msg.id}:`, error.message);
  }

  console.log("✅ [Mehfil:DB-Seed] Supabase database successfully seeded!");
}

main().catch((err) => {
  console.error("❌ [Mehfil:DB-Seed] Error seeding database:", err);
  process.exit(1);
});

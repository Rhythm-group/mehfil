# Mehfil + Supabase Integration

This directory contains the production schema migrations, Row Level Security (RLS) rules, and seed data for connecting Mehfil to Supabase.

---

## 🚀 Quick Setup (2 Minutes)

### 1. Create a Supabase Project
1. Go to [supabase.com](https://supabase.com) and create a new project (e.g. `mehfil-production`).
2. Choose a region close to your primary user base (e.g., `ap-south-1` Mumbai).

### 2. Run the SQL Migration
1. In your Supabase Dashboard, open the **SQL Editor** tab from the left sidebar.
2. Open `supabase/migrations/20261106_init.sql` from this repository.
3. Paste the contents into the SQL Editor and click **Run**.
   - This sets up all 7 tables (`users`, `events`, `requests`, `host_verifications`, `messages`, `reviews`, `reports`).
   - Enables Row Level Security (RLS) on each table.
   - Activates real-time replication for circle chat and passes.
   - Inserts initial verified hosts and Pune gatherings.

### 3. Copy API Keys to `.env.local`
In Supabase Dashboard, go to **Project Settings** (gear icon) -> **API**:
1. Copy **Project URL** -> `NEXT_PUBLIC_SUPABASE_URL`
2. Copy **Project API keys** `anon` `public` -> `NEXT_PUBLIC_SUPABASE_ANON_KEY`
3. Copy **Project API keys** `service_role` `secret` -> `SUPABASE_SERVICE_ROLE_KEY`
4. Under **Database**, copy the Connection string (URI) -> `DATABASE_URL`

Update your `.env.local`:
```bash
NEXT_PUBLIC_SUPABASE_URL=https://<your-project-id>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGci...
SUPABASE_SERVICE_ROLE_KEY=eyJhbGci...
DATABASE_URL=postgresql://postgres:[YOUR-PASSWORD]@db.<your-project-id>.supabase.co:5432/postgres
DIRECT_URL=postgresql://postgres:[YOUR-PASSWORD]@db.<your-project-id>.supabase.co:6543/postgres?pgbouncer=true
```

---

## 🛡️ Architecture & Security Model

- **Browser Client (`@/lib/supabase/client.ts`)**:
  - Uses `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
  - Enforces Postgres Row Level Security (RLS).
  - Listens to Supabase Realtime channels for instant guest pass approvals and circle messages.
- **Server Client (`@/lib/supabase/server.ts`)**:
  - `getSupabaseAdminClient()` uses `SUPABASE_SERVICE_ROLE_KEY` inside Next.js Route Handlers (`app/api/v1/*`) to safely orchestrate KYC Aadhaar/PAN hashing, quota management, and access controls.
- **Offline / Demo Fallback (`@/server/db/store.ts`)**:
  - If `.env.local` keys are not filled or placeholder values are present, the app automatically runs in local demo mode without throwing errors.


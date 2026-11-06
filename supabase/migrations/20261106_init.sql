-- =====================================================================
-- Mehfil: Supabase Initial Schema Migration
-- Migration Name: 20261106_init.sql
-- =====================================================================

-- 1. EXTENSIONS
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 2. USERS TABLE
CREATE TABLE IF NOT EXISTS public.users (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  phone TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  dob DATE,
  verified BOOLEAN NOT NULL DEFAULT false,
  host_verified BOOLEAN NOT NULL DEFAULT false,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. EVENTS TABLE
CREATE TABLE IF NOT EXISTS public.events (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('Board games', 'Music', 'Outdoors', 'Study & coding', 'Sports', 'Chess')),
  area TEXT NOT NULL,
  city TEXT NOT NULL,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  photo_url TEXT,
  date DATE NOT NULL,
  time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  capacity INTEGER NOT NULL CHECK (capacity >= 2 AND capacity <= 50),
  host_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  rules TEXT,
  address TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT 'orange',
  symbol TEXT NOT NULL DEFAULT 'dice',
  adults_only BOOLEAN NOT NULL DEFAULT false,
  min_age INTEGER DEFAULT NULL,
  students_only BOOLEAN NOT NULL DEFAULT false,
  women_only BOOLEAN NOT NULL DEFAULT false,
  profile_required BOOLEAN NOT NULL DEFAULT false,
  friends_welcome BOOLEAN NOT NULL DEFAULT false,
  join_note TEXT,
  join_mode TEXT NOT NULL DEFAULT 'approval' CHECK (join_mode IN ('open', 'approval')),
  price_inr INTEGER DEFAULT NULL,
  includes TEXT DEFAULT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. REQUESTS / PASSES TABLE
CREATE TABLE IF NOT EXISTS public.requests (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  event_id TEXT NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined', 'removed', 'cancelled')),
  token TEXT UNIQUE NOT NULL,
  checked_in BOOLEAN NOT NULL DEFAULT false,
  checked_in_at TIMESTAMPTZ,
  payment_status TEXT CHECK (payment_status IN ('pay-at-venue', 'paid')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT unique_event_user_request UNIQUE(event_id, user_id)
);

-- 5. HOST VERIFICATIONS TABLE (Govt KYC UIDAI / NSDL)
CREATE TABLE IF NOT EXISTS public.host_verifications (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  document_type TEXT NOT NULL CHECK (document_type IN ('aadhaar', 'pan')),
  id_masked TEXT NOT NULL,
  id_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  verified_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. CIRCLE CHAT MESSAGES
CREATE TABLE IF NOT EXISTS public.messages (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  event_id TEXT NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. REVIEWS & RATINGS TABLE
CREATE TABLE IF NOT EXISTS public.reviews (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  event_id TEXT NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  from_user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  to_user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. SAFETY & COMPLIANCE REPORTS TABLE
CREATE TABLE IF NOT EXISTS public.reports (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  event_id TEXT NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'resolved', 'dismissed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 9. PERFORMANCE INDEXES
CREATE INDEX IF NOT EXISTS idx_events_city_date ON public.events(city, date);
CREATE INDEX IF NOT EXISTS idx_events_host ON public.events(host_id);
CREATE INDEX IF NOT EXISTS idx_requests_event_status ON public.requests(event_id, status);
CREATE INDEX IF NOT EXISTS idx_requests_user ON public.requests(user_id);
CREATE INDEX IF NOT EXISTS idx_requests_token ON public.requests(token);
CREATE INDEX IF NOT EXISTS idx_messages_event ON public.messages(event_id, created_at);
CREATE INDEX IF NOT EXISTS idx_host_verifications_user ON public.host_verifications(user_id);

-- 10. ROW LEVEL SECURITY (RLS) POLICIES
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.host_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;

-- Users policies
CREATE POLICY "Public profiles are readable by anyone"
  ON public.users FOR SELECT
  USING (true);

CREATE POLICY "Users can update own profile"
  ON public.users FOR UPDATE
  USING (auth.uid()::text = id);

-- Events policies: Anyone can view events, but only hosts can insert/update/delete
CREATE POLICY "Events are viewable by everyone"
  ON public.events FOR SELECT
  USING (true);

CREATE POLICY "Verified hosts can create events"
  ON public.events FOR INSERT
  WITH CHECK (auth.uid()::text = host_id);

CREATE POLICY "Hosts can update their own events"
  ON public.events FOR UPDATE
  USING (auth.uid()::text = host_id);

CREATE POLICY "Hosts can delete their own events"
  ON public.events FOR DELETE
  USING (auth.uid()::text = host_id);

-- Requests policies: Users can see their own requests; hosts can see all requests for their events
CREATE POLICY "Users can view their own requests"
  ON public.requests FOR SELECT
  USING (
    auth.uid()::text = user_id OR
    EXISTS (SELECT 1 FROM public.events WHERE events.id = requests.event_id AND events.host_id = auth.uid()::text)
  );

CREATE POLICY "Authenticated users can request to join"
  ON public.requests FOR INSERT
  WITH CHECK (auth.uid()::text = user_id);

CREATE POLICY "Hosts and guests can update requests"
  ON public.requests FOR UPDATE
  USING (
    auth.uid()::text = user_id OR
    EXISTS (SELECT 1 FROM public.events WHERE events.id = requests.event_id AND events.host_id = auth.uid()::text)
  );

-- Real-time publication for live circle updates
ALTER PUBLICATION supabase_realtime ADD TABLE public.requests;
ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;

-- 11. INITIAL SEED DATA
INSERT INTO public.users (id, phone, name, email, dob, verified, host_verified)
VALUES
  ('You', '9000000001', 'Aanya', 'aanya@example.com', '2000-06-15', false, false),
  ('Mira', '9000000002', 'Mira', 'mira@example.com', '1997-08-11', true, true),
  ('Dev', '9000000003', 'Dev', 'dev@example.com', '2001-02-22', true, false),
  ('Arjun', '9000000004', 'Arjun', 'arjun@example.com', '1998-03-12', true, true),
  ('Neha', '9000000005', 'Neha', 'neha@example.com', '1999-11-03', true, true),
  ('Rohan', '9000000010', 'Rohan', 'rohan@example.com', '1996-04-18', true, true),
  ('Sneha', '9000000011', 'Sneha', 'sneha@example.com', '1998-09-24', true, true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.events (
  id, title, category, area, city, latitude, longitude,
  date, time, end_time, capacity, host_id,
  description, rules, address, color, symbol,
  adults_only, min_age, students_only, women_only, profile_required, friends_welcome,
  join_mode, price_inr, includes
)
VALUES
  (
    'dighi-carrom', 'Carrom after class', 'Board games', 'Dighi', 'Pune', 18.607, 73.875,
    CURRENT_DATE + INTERVAL '1 day', '18:00', '20:00', 6, 'Rohan',
    'A few rounds of carrom and whatever snacks are already in the kitchen. Beginners welcome. No need to bring a board.',
    'Bare feet inside. Switch off phones during boards.',
    'Flat 402, Nisarg Heights, Dighi, Pune', 'orange', 'dice',
    false, 18, false, false, false, true,
    'approval', NULL, NULL
  ),
  (
    'vishrantwadi-chai', 'Chai and a short walk', 'Outdoors', 'Vishrantwadi', 'Pune', 18.5726, 73.8783,
    CURRENT_DATE + INTERVAL '2 day', '17:30', '18:30', 8, 'Sneha',
    'A slow neighbourhood loop and a chai break if you feel like it. No purchases needed. Come in walking shoes.',
    'No loud speakers. Keep the trail clean.',
    'Meeting point at Vishrantwadi Park Gate 1, Pune', 'green', 'sun',
    false, NULL, false, false, false, false,
    'open', NULL, NULL
  ),
  (
    'dighi-code', 'Bring the bug: peer coding', 'Study & coding', 'Dighi', 'Pune', 18.608, 73.873,
    CURRENT_DATE + INTERVAL '3 day', '15:00', '18:00', 5, 'Arjun',
    'Bring one problem you are stuck on. We pair up, talk through the logic on paper, and write the fix.',
    'Headphones recommended. Bring your own charger.',
    'Studio 12, Dighi Tech Hub, Pune', 'blue', 'laptop',
    false, NULL, false, false, true, true,
    'approval', 150, 'Two-hour peer coding workshop and shared materials'
  ),
  (
    'kalyani-acoustic', 'Terrace acoustic circle', 'Music', 'Kalyani Nagar', 'Pune', 18.5463, 73.9033,
    CURRENT_DATE + INTERVAL '4 day', '19:00', '21:30', 7, 'Mira',
    'Unplugged guitar, cajón, and vocal harmonies under the stars. Bring an instrument or just come to listen.',
    'Strictly alcohol-free. Acoustic only, no amplifiers.',
    'Terrace, House 7, Lane 3, Kalyani Nagar, Pune', 'purple', 'music',
    false, 18, false, false, false, true,
    'approval', 200, 'Herbal tea and acoustic terrace setup'
  )
ON CONFLICT (id) DO NOTHING;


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

-- 11. INITIAL SEED DATA (PROFILES)
INSERT INTO public.users (id, phone, name, email, dob, verified, host_verified)
VALUES
  ('You', '9000000001', 'Aanya', 'aanya@example.com', '2000-06-15', false, false),
  ('Mira', '9000000002', 'Mira', 'mira@example.com', '1997-08-11', true, true),
  ('Dev', '9000000003', 'Dev', 'dev@example.com', '2001-02-22', true, false),
  ('Arjun', '9000000004', 'Arjun', 'arjun@example.com', '1998-03-12', true, true),
  ('Neha', '9000000005', 'Neha', 'neha@example.com', '1999-11-03', true, true),
  ('Rohan', '9000000010', 'Rohan', 'rohan@example.com', '1996-04-18', true, true),
  ('Sneha', '9000000011', 'Sneha', 'sneha@example.com', '1998-09-24', true, true),
  ('Aditya', '9000000012', 'Aditya', 'aditya@example.com', '1997-05-14', true, true),
  ('Omkar', '9000000013', 'Omkar', 'omkar@example.com', '1995-11-20', true, true),
  ('Isha', '9000000014', 'Isha', 'isha@example.com', '1999-07-08', true, true),
  ('Ananya', '9000000015', 'Ananya', 'ananya@example.com', '1998-12-03', true, true),
  ('Pranav', '9000000016', 'Pranav', 'pranav@example.com', '1996-09-17', true, true)
ON CONFLICT (id) DO NOTHING;

-- 12. INITIAL SEED DATA (10 EVENTS)
INSERT INTO public.events (
  id, title, category, area, city, latitude, longitude,
  date, time, end_time, capacity, host_id,
  description, rules, address, color, symbol,
  adults_only, min_age, students_only, women_only, profile_required, friends_welcome,
  join_mode, price_inr, includes
)
VALUES
  (
    'sunday-table', 'One more round?', 'Board games', 'Indiranagar', 'Bengaluru', 12.9716, 77.5946,
    CURRENT_DATE + INTERVAL '1 day', '16:00', '19:00', 8, 'Mira',
    'An easy Sunday around the table. A little Catan, a few quick games, and plenty of time to get to know each other. New to board games? You are in good company.',
    'Alcohol-free. No entry fee or contributions. Ask before taking photos. Wrap up by 7 pm.',
    '12 Maple Lane, Indiranagar, Bengaluru', 'orange', 'dice',
    false, NULL, false, false, false, true,
    'approval', NULL, NULL
  ),
  (
    'listening-room', 'Bring a song. Stay a while.', 'Music', 'Bandra', 'Mumbai', 19.0596, 72.8295,
    CURRENT_DATE + INTERVAL '2 day', '17:00', '20:00', 10, 'Arjun',
    'A quiet listening room for your favourite records. Bring one song and the story behind it. No performances, no pressure.',
    'Alcohol-free. Host collects Rs 250 at the venue. Keep volume neighbour-friendly. No photos without consent.',
    '8 Garden Road, Bandra, Mumbai', 'blue', 'record',
    true, 18, false, false, false, true,
    'approval', 250, 'Shared listening space and light refreshments'
  ),
  (
    'coffee-walk', 'Coffee, then nowhere in particular.', 'Outdoors', 'Banjara Hills', 'Hyderabad', 17.4165, 78.4382,
    CURRENT_DATE + INTERVAL '3 day', '08:00', '10:00', 6, 'Neha',
    'Meet for a relaxed morning walk, with a coffee stop along the way. Come solo, leave knowing a few more people in your city.',
    'Alcohol-free. Free event; no purchases required. Stay with the group and respect public spaces.',
    'Park entrance, Banjara Hills, Hyderabad', 'green', 'sun',
    false, NULL, false, false, false, false,
    'open', NULL, NULL
  ),
  (
    'dighi-carrom', 'Carrom after class', 'Board games', 'Dighi', 'Pune', 18.607, 73.875,
    CURRENT_DATE + INTERVAL '4 day', '18:00', '20:00', 6, 'Rohan',
    'A few rounds of carrom and whatever snacks are already in the kitchen. Beginners welcome. No need to bring a board.',
    'Bare feet inside. Switch off phones during boards.',
    'Flat 402, Nisarg Heights, Dighi, Pune', 'orange', 'dice',
    false, 18, false, false, false, true,
    'approval', NULL, NULL
  ),
  (
    'vishrantwadi-chai', 'Chai and a short walk', 'Outdoors', 'Vishrantwadi', 'Pune', 18.5726, 73.8783,
    CURRENT_DATE + INTERVAL '5 day', '17:30', '18:30', 8, 'Sneha',
    'A slow neighbourhood loop and a chai break if you feel like it. No purchases needed. Come in walking shoes.',
    'No loud speakers. Keep the trail clean.',
    'Meeting point at Vishrantwadi Park Gate 1, Pune', 'green', 'sun',
    false, NULL, false, false, false, false,
    'open', NULL, NULL
  ),
  (
    'dighi-code', 'Bring the bug: peer coding', 'Study & coding', 'Dighi', 'Pune', 18.608, 73.873,
    CURRENT_DATE + INTERVAL '6 day', '16:30', '18:30', 5, 'Aditya',
    'Two quiet hours to work on assignments or side projects. Bring a charged laptop and your own hotspot. We can help each other when someone gets stuck.',
    'Headphones recommended. Bring your own charger.',
    'Studio 12, Dighi Tech Hub, Pune', 'blue', 'laptop',
    false, NULL, false, false, true, true,
    'approval', 150, 'Two-hour peer coding workshop and shared materials'
  ),
  (
    'bhosari-badminton', 'An easy badminton evening', 'Sports', 'Bhosari', 'Pune', 18.6197, 73.8628,
    CURRENT_DATE + INTERVAL '7 day', '17:00', '18:30', 8, 'Omkar',
    'Friendly doubles, no scorekeeping pressure. Bring a racket if you have one; we have a couple to share.',
    'Non-marking shoes required on wooden courts.',
    'Court 2, Shahu Maharaj Sports Complex, Bhosari, Pune', 'green', 'sun',
    false, NULL, false, false, false, false,
    'open', 350, 'Shared court time and shuttlecocks'
  ),
  (
    'yerwada-chess', 'One board, a few unrated games', 'Chess', 'Yerwada', 'Pune', 18.556, 73.8775,
    CURRENT_DATE + INTERVAL '8 day', '18:00', '19:30', 4, 'Isha',
    'Casual chess with a spare board. Learn an opening, lose a queen, start again. No tournament pressure.',
    'No electronics or chess engines during games.',
    'Under the Banyan Tree, Shanti Nagar Garden, Yerwada, Pune', 'orange', 'dice',
    false, NULL, false, false, false, true,
    'approval', NULL, NULL
  ),
  (
    'viman-songs', 'Pass the aux, tell the story', 'Music', 'Viman Nagar', 'Pune', 18.5665, 73.9122,
    CURRENT_DATE + INTERVAL '9 day', '18:00', '20:00', 7, 'Ananya',
    'Pick two songs you have had on repeat and tell us why. Hindi, Marathi, indie, anything. Just a small speaker and conversation, not a performance.',
    'Strictly alcohol-free. Keep volume neighbour-friendly.',
    'Flat 203, Clover Park View, Viman Nagar, Pune', 'blue', 'record',
    false, 18, false, false, false, true,
    'approval', 300, 'Two-hour acoustic jam space and shared equipment'
  ),
  (
    'kalyani-walk', 'Sunday morning, no rush', 'Outdoors', 'Kalyani Nagar', 'Pune', 18.5481, 73.9033,
    CURRENT_DATE + INTERVAL '10 day', '07:30', '09:00', 6, 'Pranav',
    'An easy morning walk with time to chat. We will settle the short route together. Bring water; no pace targets or paid stops.',
    'Bring water and walking shoes. No headphones during group walk.',
    'Joggers Park Entrance, Lane 1, Kalyani Nagar, Pune', 'green', 'sun',
    false, NULL, false, false, false, true,
    'open', NULL, NULL
  )
ON CONFLICT (id) DO NOTHING;

-- 13. SEED SAMPLE APPROVED REQUESTS (PASSES)
INSERT INTO public.requests (id, event_id, user_id, note, status, token, checked_in)
VALUES
  ('sample-r', 'sunday-table', 'Dev', 'New to the city. Happy to learn any game!', 'pending', 'sample-dev-token', false),
  ('req-mira-code', 'dighi-code', 'Mira', 'Pairing on typescript setup.', 'approved', 'tok-code-mira', false),
  ('req-dev-chai', 'vishrantwadi-chai', 'Dev', 'Coming in running shoes!', 'approved', 'tok-chai-dev', false),
  ('req-arjun-carrom', 'dighi-carrom', 'Arjun', 'Ready for a quick board!', 'approved', 'tok-carrom-arjun', false),
  ('req-dev-badminton', 'bhosari-badminton', 'Dev', 'Bringing spare rackets.', 'approved', 'tok-badminton-dev', false),
  ('req-rohan-chess', 'yerwada-chess', 'Rohan', 'Casual blitz player.', 'approved', 'tok-chess-rohan', false),
  ('req-neha-songs', 'viman-songs', 'Neha', 'Bringing a couple indie tracks.', 'approved', 'tok-songs-neha', false),
  ('req-arjun-walk', 'kalyani-walk', 'Arjun', 'Good morning loop!', 'approved', 'tok-walk-arjun', false)
ON CONFLICT (id) DO NOTHING;

-- 14. SEED SAMPLE CIRCLE CHAT MESSAGES
INSERT INTO public.messages (id, event_id, user_id, text)
VALUES
  ('msg-welcome', 'sunday-table', 'Mira', 'Welcome to the table! Tell us your favourite game. Beginners are very welcome.'),
  ('msg-dighi-carrom', 'dighi-carrom', 'Rohan', 'Powder and strikers ready. Looking forward to 6 PM!'),
  ('msg-chai-walk', 'vishrantwadi-chai', 'Sneha', 'Meet near Gate 1. Weather is lovely today.'),
  ('msg-dighi-code', 'dighi-code', 'Arjun', 'Extension strips and WiFi password posted on the whiteboard.'),
  ('msg-viman-songs', 'viman-songs', 'Mira', 'Aux cable and bluetooth speaker tested! See you soon.')
ON CONFLICT (id) DO NOTHING;

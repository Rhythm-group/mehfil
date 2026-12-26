-- People: profile photos and "about me", following hosts, blocking, and reporting a person.
-- Safe to run more than once.

-- 1. Profiles
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS bio TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS interests TEXT[] NOT NULL DEFAULT '{}';
DO $$ BEGIN
  ALTER TABLE public.users ADD CONSTRAINT users_bio_length CHECK (bio IS NULL OR char_length(bio) <= 160);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.users ADD CONSTRAINT users_interests_count CHECK (cardinality(interests) <= 5);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Profile photos are public; the server writes them with the service role.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('avatars', 'avatars', true, 1048576, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

-- New "hosts I follow" notification setting, on for everyone (missing keys already read as on).
ALTER TABLE public.users ALTER COLUMN email_prefs
  SET DEFAULT '{"updates": true, "reminders": true, "hostAlerts": true, "followedHosts": true}'::jsonb;

-- 2. Following hosts and blocking people
CREATE TABLE IF NOT EXISTS public.follows (
  follower_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  host_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, host_id),
  CHECK (follower_id <> host_id)
);
CREATE INDEX IF NOT EXISTS idx_follows_host ON public.follows(host_id);

CREATE TABLE IF NOT EXISTS public.blocks (
  blocker_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  blocked_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);
CREATE INDEX IF NOT EXISTS idx_blocks_blocked ON public.blocks(blocked_id);

ALTER TABLE public.follows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blocks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.follows, public.blocks FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.follows, public.blocks TO service_role;

-- 3. Reporting a person (not only a gathering)
ALTER TABLE public.reports ALTER COLUMN event_id DROP NOT NULL;
ALTER TABLE public.reports ADD COLUMN IF NOT EXISTS target_user_id TEXT REFERENCES public.users(id) ON DELETE CASCADE;
DO $$ BEGIN
  ALTER TABLE public.reports ADD CONSTRAINT reports_has_subject CHECK (event_id IS NOT NULL OR target_user_id IS NOT NULL);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 4. How many gatherings each person attended (was checked in at), for hosts reviewing requests.
CREATE OR REPLACE FUNCTION public.mehfil_attended(p_user_ids TEXT[])
RETURNS TABLE (user_id TEXT, attended INT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT r.user_id, count(*)::int FROM public.requests r
  WHERE r.user_id = ANY(p_user_ids) AND r.checked_in GROUP BY r.user_id;
$$;

-- "Aman Vaibhav" → "Aman V.", as listings show hosts.
CREATE OR REPLACE FUNCTION public.mehfil_public_name(p_name TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE SET search_path = public
AS $$
  SELECT CASE
    WHEN p_name IS NULL OR btrim(p_name) = '' OR p_name = 'New member' THEN 'Mehfil host'
    WHEN position(' ' IN btrim(p_name)) = 0 THEN btrim(p_name)
    ELSE split_part(btrim(p_name), ' ', 1) || ' ' || upper(left(regexp_replace(btrim(p_name), '^.*\s', ''), 1)) || '.'
  END;
$$;

-- 5. Listing facts now include the host's photo (the return type changes, so replace the function).
DROP FUNCTION IF EXISTS public.mehfil_listing_facts(TEXT[]);
CREATE FUNCTION public.mehfil_listing_facts(p_event_ids TEXT[])
RETURNS TABLE (event_id TEXT, taken INT, host_name TEXT, host_avatar TEXT, host_verified BOOLEAN, hosted INT, rating NUMERIC, rating_count INT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  WITH ev AS (SELECT id, host_id FROM public.events WHERE id = ANY(p_event_ids)),
  hosts AS (SELECT DISTINCT host_id FROM ev),
  today AS (SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date AS d),
  taken AS (
    SELECT r.event_id, count(*)::int AS n FROM public.requests r JOIN ev ON ev.id = r.event_id
    WHERE r.status = 'approved' GROUP BY r.event_id),
  hosted AS (
    SELECT e.host_id, count(*)::int AS n FROM public.events e JOIN hosts h ON h.host_id = e.host_id, today
    WHERE e.status = 'published' AND e.date < today.d GROUP BY e.host_id),
  ratings AS (
    SELECT e.host_id, round(avg(rv.rating), 1) AS avg, count(*)::int AS n
    FROM public.reviews rv JOIN public.events e ON e.id = rv.event_id JOIN hosts h ON h.host_id = e.host_id, today
    WHERE rv.to_user_id = e.host_id
      AND (e.date < today.d - 7 OR EXISTS (
        SELECT 1 FROM public.reviews back
        WHERE back.event_id = rv.event_id AND back.from_user_id = rv.to_user_id AND back.to_user_id = rv.from_user_id))
    GROUP BY e.host_id)
  SELECT ev.id, coalesce(t.n, 0), u.name, u.avatar_url, u.host_verified, coalesce(hd.n, 0),
    CASE WHEN coalesce(rt.n, 0) >= 3 THEN rt.avg END, coalesce(rt.n, 0)
  FROM ev JOIN public.users u ON u.id = ev.host_id
  LEFT JOIN taken t ON t.event_id = ev.id
  LEFT JOIN hosted hd ON hd.host_id = ev.host_id
  LEFT JOIN ratings rt ON rt.host_id = ev.host_id;
$$;

-- 6. Followers hear when a host publishes a gathering (not people either of them has blocked).
CREATE OR REPLACE FUNCTION public.mehfil_queue_new_gathering()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NEW.status <> 'published' THEN RETURN NEW; END IF;
  INSERT INTO public.notifications (user_id, event_id, kind, data, dedupe_key)
  SELECT f.follower_id, NEW.id, 'host_new_gathering',
    public.mehfil_event_facts(NEW) || jsonb_build_object('hostName', public.mehfil_public_name(u.name)),
    'host_new_gathering:' || NEW.id || ':' || f.follower_id
  FROM public.follows f JOIN public.users u ON u.id = NEW.host_id
  WHERE f.host_id = NEW.host_id
    AND NOT EXISTS (SELECT 1 FROM public.blocks b
      WHERE (b.blocker_id = f.follower_id AND b.blocked_id = NEW.host_id) OR (b.blocker_id = NEW.host_id AND b.blocked_id = f.follower_id))
  ON CONFLICT (dedupe_key) DO NOTHING;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- Telling followers must never stop a gathering being published.
  RAISE WARNING 'mehfil follower notices not queued: %', SQLERRM;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS mehfil_new_gathering_notice ON public.events;
CREATE TRIGGER mehfil_new_gathering_notice AFTER INSERT ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.mehfil_queue_new_gathering();

REVOKE ALL ON FUNCTION public.mehfil_attended(TEXT[]), public.mehfil_listing_facts(TEXT[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mehfil_attended(TEXT[]), public.mehfil_listing_facts(TEXT[]) TO service_role;

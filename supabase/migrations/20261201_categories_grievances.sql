-- Expand the native category vocabulary without invalidating existing events.
ALTER TABLE public.events DROP CONSTRAINT IF EXISTS events_category_check;
ALTER TABLE public.events ADD CONSTRAINT events_category_check CHECK (category IN (
  'Board games', 'Study & coding', 'Chess',
  'Games', 'Food', 'Outdoors', 'Sports', 'Creative', 'Music', 'Tech',
  'Books', 'Film', 'Wellness', 'Social', 'Learning', 'Volunteering', 'Other'
));

CREATE TABLE IF NOT EXISTS public.grievances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  complainant_name text NOT NULL,
  complainant_email text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('safety', 'content', 'privacy', 'urgent_privacy', 'removal', 'other')),
  source_url text,
  details text NOT NULL,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'acknowledged', 'investigating', 'resolved', 'closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  acknowledged_at timestamptz,
  resolved_at timestamptz
);
CREATE INDEX IF NOT EXISTS grievances_queue_idx ON public.grievances(status, created_at);
CREATE INDEX IF NOT EXISTS grievances_email_recent_idx ON public.grievances(complainant_email, created_at DESC);
ALTER TABLE public.grievances ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.grievances FROM anon, authenticated;

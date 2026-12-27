-- Feed city counts and reminder scheduling fixes. Safe to run more than once.

-- 1. Exclude gatherings that have already started today (matches publicFeed and mehfil_reserve).
--    Keep date >= today sargable so PostgreSQL can scan idx_events_feed.
CREATE OR REPLACE FUNCTION public.mehfil_feed_cities()
RETURNS TABLE (city TEXT, gatherings INT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT city, count(*)::int
  FROM public.events
  WHERE status = 'published'
    AND date >= (now() AT TIME ZONE 'Asia/Kolkata')::date
    AND (
      date > (now() AT TIME ZONE 'Asia/Kolkata')::date
      OR time::time > (now() AT TIME ZONE 'Asia/Kolkata')::time
    )
    AND coalesce(city, '') <> ''
  GROUP BY city
  ORDER BY count(*) DESC, city
  LIMIT 50;
$$;

-- 2. Fix host_summary seat/pending counts for +1 parties, and send day-of reminders 2 hours
--    before early-morning gatherings (<= 11:00 IST) instead of waiting until 09:00 IST.
CREATE OR REPLACE FUNCTION public.mehfil_queue_reminders(p_now TIMESTAMPTZ DEFAULT now())
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_now TIMESTAMP := p_now AT TIME ZONE 'Asia/Kolkata';
  v_today DATE := (p_now AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  IF v_now::time >= TIME '19:00' THEN
    INSERT INTO public.notifications (user_id, event_id, kind, data, dedupe_key)
    SELECT r.user_id, e.id, 'reminder_eve', public.mehfil_event_facts(e), 'reminder_eve:' || e.id || ':' || r.user_id
    FROM public.events e JOIN public.requests r ON r.event_id = e.id
    WHERE e.status = 'published' AND e.date = v_today + 1 AND r.status = 'approved' AND r.updated_at < p_now - interval '2 hours'
    ON CONFLICT (dedupe_key) DO NOTHING;

    INSERT INTO public.notifications (user_id, event_id, kind, data, dedupe_key)
    SELECT e.host_id, e.id, 'host_summary', public.mehfil_event_facts(e) || jsonb_build_object(
        'confirmed', public.mehfil_taken(e.id),
        'pending', (SELECT count(*) FROM public.requests r WHERE r.event_id = e.id AND r.status = 'pending' AND r.companion_of IS NULL)),
      'host_summary:' || e.id
    FROM public.events e WHERE e.status = 'published' AND e.date = v_today + 1
    ON CONFLICT (dedupe_key) DO NOTHING;
  END IF;

  INSERT INTO public.notifications (user_id, event_id, kind, data, dedupe_key)
  SELECT r.user_id, e.id, 'reminder_day', public.mehfil_event_facts(e), 'reminder_day:' || e.id || ':' || r.user_id
  FROM public.events e JOIN public.requests r ON r.event_id = e.id
  WHERE e.status = 'published'
    AND e.date = v_today
    AND public.mehfil_event_start(e) > p_now
    AND p_now >= CASE
      WHEN e.time::time <= TIME '11:00' THEN public.mehfil_event_start(e) - interval '2 hours'
      ELSE (v_today + TIME '09:00') AT TIME ZONE 'Asia/Kolkata'
    END
    AND r.status = 'approved'
    AND r.updated_at < p_now - interval '2 hours'
  ON CONFLICT (dedupe_key) DO NOTHING;

  IF v_now::time >= TIME '10:00' THEN
    INSERT INTO public.notifications (user_id, event_id, kind, data, dedupe_key)
    SELECT r.user_id, e.id, 'feedback', public.mehfil_event_facts(e), 'feedback:' || e.id || ':' || r.user_id
    FROM public.events e JOIN public.requests r ON r.event_id = e.id
    WHERE e.status = 'published' AND e.date = v_today - 1 AND r.status = 'approved' AND r.checked_in
    ON CONFLICT (dedupe_key) DO NOTHING;

    INSERT INTO public.notifications (user_id, event_id, kind, data, dedupe_key)
    SELECT e.host_id, e.id, 'host_feedback', public.mehfil_event_facts(e), 'host_feedback:' || e.id
    FROM public.events e
    WHERE e.status = 'published' AND e.date = v_today - 1
      AND EXISTS (SELECT 1 FROM public.requests r WHERE r.event_id = e.id AND r.checked_in)
    ON CONFLICT (dedupe_key) DO NOTHING;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.mehfil_feed_cities(), public.mehfil_queue_reminders(TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mehfil_feed_cities() TO service_role;


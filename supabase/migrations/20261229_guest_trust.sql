-- Public facts guests see with listings, and the cities that have gatherings.
-- Safe to run more than once.

-- 1. For a page of listings in one call: places taken, and the host's name, verification,
--    gatherings hosted and rating.
--    A rating counts towards the public average only once it can no longer be traced to one
--    guest's still-private review: when both people have reviewed each other, or a week after the
--    gathering. The average is returned only from 3 ratings up.
CREATE OR REPLACE FUNCTION public.mehfil_listing_facts(p_event_ids TEXT[])
RETURNS TABLE (event_id TEXT, taken INT, host_name TEXT, host_verified BOOLEAN, hosted INT, rating NUMERIC, rating_count INT)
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
  SELECT ev.id, coalesce(t.n, 0), u.name, u.host_verified, coalesce(hd.n, 0),
    CASE WHEN coalesce(rt.n, 0) >= 3 THEN rt.avg END, coalesce(rt.n, 0)
  FROM ev JOIN public.users u ON u.id = ev.host_id
  LEFT JOIN taken t ON t.event_id = ev.id
  LEFT JOIN hosted hd ON hd.host_id = ev.host_id
  LEFT JOIN ratings rt ON rt.host_id = ev.host_id;
$$;

-- 2. Cities with upcoming gatherings, busiest first, for the Discover city picker.
CREATE OR REPLACE FUNCTION public.mehfil_feed_cities()
RETURNS TABLE (city TEXT, gatherings INT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT city, count(*)::int FROM public.events
  WHERE status = 'published' AND date >= (now() AT TIME ZONE 'Asia/Kolkata')::date AND coalesce(city, '') <> ''
  GROUP BY city ORDER BY count(*) DESC, city LIMIT 50;
$$;

REVOKE ALL ON FUNCTION public.mehfil_listing_facts(TEXT[]), public.mehfil_feed_cities() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mehfil_listing_facts(TEXT[]), public.mehfil_feed_cities() TO service_role;

-- Counting places taken per event.
CREATE INDEX IF NOT EXISTS idx_requests_event_status ON public.requests(event_id, status);

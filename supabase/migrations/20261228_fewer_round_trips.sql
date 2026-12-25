-- Fewer database round trips for rooms and the public feed.
-- Safe to run more than once.

-- 1. Room access in one call: the event's basics plus whether the user may enter its room
--    (the host, or a confirmed guest). Returns NULL when the event does not exist.
CREATE OR REPLACE FUNCTION public.mehfil_room_access(p_event_id TEXT, p_user_id TEXT)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'id', e.id, 'host_id', e.host_id, 'date', e.date, 'status', e.status,
    'member', e.host_id = p_user_id OR EXISTS (
      SELECT 1 FROM public.requests r
      WHERE r.event_id = e.id AND r.user_id = p_user_id AND r.status = 'approved'))
  FROM public.events e WHERE e.id = p_event_id;
$$;

-- 2. Sending a message in one call: access check, rate limit and insert together.
--    The advisory lock serialises one sender's messages in one room, so the limit can't be raced.
CREATE OR REPLACE FUNCTION public.mehfil_send_message(p_event_id TEXT, p_user_id TEXT, p_text TEXT)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_event public.events;
  v_message public.messages;
BEGIN
  IF p_text IS NULL OR length(btrim(p_text)) = 0 OR length(p_text) > 1000 THEN
    RAISE EXCEPTION 'Invalid message';
  END IF;
  SELECT * INTO v_event FROM public.events WHERE id = p_event_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Event not found'; END IF;
  IF v_event.status <> 'published' THEN RAISE EXCEPTION 'This gathering is closed'; END IF;
  IF v_event.host_id <> p_user_id AND NOT EXISTS (
    SELECT 1 FROM public.requests
    WHERE event_id = p_event_id AND user_id = p_user_id AND status = 'approved') THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext(p_event_id || ':' || p_user_id));
  IF (SELECT count(*) FROM (
        SELECT 1 FROM public.messages
        WHERE event_id = p_event_id AND user_id = p_user_id AND created_at > now() - interval '1 minute'
        LIMIT 20) recent) >= 20 THEN
    RAISE EXCEPTION 'You''re sending messages very quickly. Wait a moment and try again.';
  END IF;
  INSERT INTO public.messages (event_id, user_id, text, created_at, updated_at)
  VALUES (p_event_id, p_user_id, p_text, clock_timestamp(), clock_timestamp())
  RETURNING * INTO v_message;
  RETURN to_jsonb(v_message) || jsonb_build_object(
    'sender', jsonb_build_object('name', (SELECT name FROM public.users WHERE id = p_user_id)));
END;
$$;

REVOKE ALL ON FUNCTION public.mehfil_room_access(TEXT,TEXT), public.mehfil_send_message(TEXT,TEXT,TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mehfil_room_access(TEXT,TEXT), public.mehfil_send_message(TEXT,TEXT,TEXT)
  TO service_role;

-- 3. The public feed is read in (date, time, id) order and paged by that key.
CREATE INDEX IF NOT EXISTS idx_events_feed ON public.events(date, time, id) WHERE status = 'published';

-- Room messages are deleted 3 days after the gathering (IST), unless a pending safety report could
-- need them. Safe to run more than once.

-- When a gathering's room closed and its messages were deleted. The room shows this instead of an empty chat.
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS messages_deleted_at TIMESTAMPTZ;

-- 1. The rule. A room is kept while a pending report concerns it: a report about the gathering, or a
--    report about a person where the reporter and the person reported were both in the room (the
--    host, or a confirmed guest). Cancelled gatherings follow the same rule, counting from their date.
--    p_now exists so the rule can be tested.
CREATE OR REPLACE FUNCTION public.mehfil_purge_room_messages(p_now TIMESTAMPTZ DEFAULT now())
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_cutoff DATE := (p_now AT TIME ZONE 'Asia/Kolkata')::date - 3;
  v_deleted INTEGER;
BEGIN
  WITH due AS (
    SELECT e.id FROM public.events e
    WHERE e.date <= v_cutoff
      AND NOT EXISTS (
        SELECT 1 FROM public.reports r
        WHERE r.status = 'pending' AND (
          r.event_id = e.id
          OR (r.target_user_id IS NOT NULL AND r.user_id IS NOT NULL
              AND (r.user_id = e.host_id OR EXISTS (SELECT 1 FROM public.requests q WHERE q.event_id = e.id AND q.user_id = r.user_id AND q.status = 'approved'))
              AND (r.target_user_id = e.host_id OR EXISTS (SELECT 1 FROM public.requests q WHERE q.event_id = e.id AND q.user_id = r.target_user_id AND q.status = 'approved')))))
  ),
  cleared AS (
    -- Every due room is marked, with or without messages, so it closes to new ones too.
    UPDATE public.events e SET messages_deleted_at = p_now
    FROM due WHERE e.id = due.id AND e.messages_deleted_at IS NULL
  ),
  removed AS (
    DELETE FROM public.messages m USING due WHERE m.event_id = due.id RETURNING 1
  )
  SELECT count(*) INTO v_deleted FROM removed;
  RETURN v_deleted;
END;
$$;

-- 2. Once a room's messages are deleted, it takes no new ones: they would vanish at the next run.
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
  IF v_event.messages_deleted_at IS NOT NULL THEN RAISE EXCEPTION 'This room''s messages have been deleted'; END IF;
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

-- 3. The schedule (every five minutes) now also deletes rooms' messages that are due.
CREATE OR REPLACE FUNCTION public.mehfil_run_scheduled()
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_url TEXT;
  v_secret TEXT;
BEGIN
  PERFORM public.mehfil_queue_reminders();
  PERFORM public.mehfil_purge_room_messages();
  DELETE FROM public.notifications
    WHERE created_at < now() - interval '120 days' AND email_status IN ('sent', 'skipped', 'failed');
  DELETE FROM public.retired_identities WHERE retired_at < now() - interval '180 days';
  IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE email_status = 'pending' AND email_send_after <= now()) THEN
    RETURN;
  END IF;
  BEGIN
    SELECT decrypted_secret INTO v_url FROM vault.decrypted_secrets WHERE name = 'mehfil_site_url';
    SELECT decrypted_secret INTO v_secret FROM vault.decrypted_secrets WHERE name = 'mehfil_cron_secret';
    IF v_url IS NOT NULL AND v_secret IS NOT NULL THEN
      PERFORM net.http_post(
        url := rtrim(v_url, '/') || '/api/v1/notifications/send/',
        headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret, 'Content-Type', 'application/json'),
        body := '{}'::jsonb);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'mehfil sender not woken: %', SQLERRM;
  END;
END;
$$;

REVOKE ALL ON FUNCTION public.mehfil_purge_room_messages(TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mehfil_send_message(TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mehfil_send_message(TEXT, TEXT, TEXT) TO service_role;

-- The purge looks up rooms by date.
CREATE INDEX IF NOT EXISTS idx_events_date ON public.events(date);

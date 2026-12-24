-- Apply after 20261123_production_backend.sql. Keep the earlier migration intact
-- so this policy also reaches databases that have already applied it.

CREATE OR REPLACE FUNCTION public.mehfil_check_in(
  p_event_id TEXT, p_host_id TEXT, p_pass TEXT
) RETURNS public.requests LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_event public.events%ROWTYPE;
  v_request public.requests%ROWTYPE;
  v_now TIMESTAMP;
BEGIN
  SELECT * INTO v_event FROM public.events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Event not found'; END IF;
  IF v_event.host_id <> p_host_id THEN RAISE EXCEPTION 'Only the host may check in'; END IF;
  IF v_event.status <> 'published' THEN RAISE EXCEPTION 'Event is closed'; END IF;
  v_now := now() AT TIME ZONE 'Asia/Kolkata';
  IF v_event.date <> v_now::date OR
     v_now < (v_event.date + v_event.time::time - interval '2 hours') OR
     v_now > (v_event.date + v_event.end_time::time) THEN
    RAISE EXCEPTION 'Check-in opens two hours before the gathering and closes at its end';
  END IF;
  SELECT * INTO v_request FROM public.requests
    WHERE event_id = p_event_id AND (token = p_pass OR ticket_code = p_pass)
    FOR UPDATE;
  IF NOT FOUND OR v_request.status <> 'approved' THEN RAISE EXCEPTION 'Invalid pass'; END IF;
  IF v_request.checked_in THEN RAISE EXCEPTION 'Pass already used'; END IF;
  UPDATE public.requests SET checked_in = true, checked_in_at = now(), updated_at = now()
    WHERE id = v_request.id RETURNING * INTO v_request;
  RETURN v_request;
END;
$$;

CREATE OR REPLACE FUNCTION public.mehfil_cancel_event(p_event_id TEXT, p_host_id TEXT)
RETURNS public.events LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_event public.events%ROWTYPE;
BEGIN
  SELECT * INTO v_event FROM public.events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Event not found'; END IF;
  IF v_event.host_id <> p_host_id THEN RAISE EXCEPTION 'Only the host may cancel'; END IF;
  IF v_event.status = 'cancelled' THEN RETURN v_event; END IF;
  IF (v_event.date + v_event.time::time) <= (now() AT TIME ZONE 'Asia/Kolkata') THEN
    RAISE EXCEPTION 'Started event cannot be cancelled here';
  END IF;
  IF EXISTS (SELECT 1 FROM public.requests
             WHERE event_id = p_event_id AND checked_in = true) THEN
    RAISE EXCEPTION 'Checked-in event cannot be cancelled here';
  END IF;
  UPDATE public.events SET status = 'cancelled' WHERE id = p_event_id RETURNING * INTO v_event;
  UPDATE public.requests SET status = 'cancelled', token = gen_random_uuid()::text,
    ticket_code = NULL, updated_at = now()
    WHERE event_id = p_event_id AND status IN ('pending', 'approved', 'waitlisted');
  RETURN v_event;
END;
$$;

REVOKE ALL ON FUNCTION public.mehfil_check_in(TEXT,TEXT,TEXT),
  public.mehfil_cancel_event(TEXT,TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mehfil_check_in(TEXT,TEXT,TEXT),
  public.mehfil_cancel_event(TEXT,TEXT) TO service_role;

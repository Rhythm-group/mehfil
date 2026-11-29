-- Apply after 20261106_init.sql. This migration removes its fictional accounts
-- and their cascaded demo events, requests, messages, and reviews.

DELETE FROM public.users WHERE id IN (
  'You', 'Mira', 'Dev', 'Arjun', 'Neha', 'Rohan', 'Sneha',
  'Aditya', 'Omkar', 'Isha', 'Ananya', 'Pranav'
);

ALTER TABLE public.requests DROP CONSTRAINT IF EXISTS requests_status_check;
ALTER TABLE public.requests ADD CONSTRAINT requests_status_check
  CHECK (status IN ('pending', 'approved', 'waitlisted', 'declined', 'removed', 'cancelled'));
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS ticket_code TEXT UNIQUE;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'published'
  CHECK (status IN ('published', 'cancelled'));

CREATE TABLE IF NOT EXISTS public.host_applications (
  user_id TEXT PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  note TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.host_applications ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_requests_waitlist
  ON public.requests(event_id, created_at, id) WHERE status = 'waitlisted';
CREATE INDEX IF NOT EXISTS idx_events_discovery
  ON public.events(city, date, id) WHERE status = 'published';
CREATE UNIQUE INDEX IF NOT EXISTS idx_reviews_one_per_pair
  ON public.reviews(event_id, from_user_id, to_user_id);

-- The app API is the sole reader/writer of private tables. Existing permissive
-- RLS policies are ineffective as a privacy boundary for columns such as address.
REVOKE ALL ON public.users, public.events, public.requests, public.host_verifications,
  public.messages, public.reviews, public.reports, public.host_applications FROM anon, authenticated;
REVOKE ALL ON public.users, public.events, public.requests, public.host_verifications,
  public.messages, public.reviews, public.reports, public.host_applications FROM PUBLIC;
GRANT ALL ON public.users, public.events, public.requests, public.host_verifications,
  public.messages, public.reviews, public.reports, public.host_applications TO service_role;

-- The live client polls the scoped API; it does not consume raw table changes.
-- Remove the demo's private-table Realtime publication entries.
ALTER PUBLICATION supabase_realtime DROP TABLE public.requests;
ALTER PUBLICATION supabase_realtime DROP TABLE public.messages;

CREATE OR REPLACE FUNCTION public.mehfil_reserve(
  p_event_id TEXT, p_user_id TEXT, p_note TEXT
) RETURNS public.requests
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_event public.events%ROWTYPE;
  v_request public.requests%ROWTYPE;
  v_taken INTEGER;
  v_status TEXT;
BEGIN
  IF length(trim(p_note)) < 1 OR length(p_note) > 1000 THEN
    RAISE EXCEPTION 'Invalid note';
  END IF;
  SELECT * INTO v_event FROM public.events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Event not found'; END IF;
  IF v_event.status <> 'published' OR
     (v_event.date + v_event.time::time) <= (now() AT TIME ZONE 'Asia/Kolkata') THEN
    RAISE EXCEPTION 'Event is closed';
  END IF;
  IF v_event.host_id = p_user_id THEN RAISE EXCEPTION 'Host cannot reserve own event'; END IF;
  IF coalesce(v_event.price_inr, 0) > 0 THEN RAISE EXCEPTION 'Paid reservations are unavailable'; END IF;

  SELECT * INTO v_request FROM public.requests
    WHERE event_id = p_event_id AND user_id = p_user_id FOR UPDATE;
  IF FOUND AND v_request.status <> 'cancelled' THEN RETURN v_request; END IF;

  SELECT count(*) INTO v_taken FROM public.requests
    WHERE event_id = p_event_id AND status = 'approved';
  IF v_taken >= v_event.capacity - 1 THEN
    v_status := 'waitlisted';
  ELSIF v_event.join_mode = 'approval' THEN
    v_status := 'pending';
  ELSE
    v_status := 'approved';
  END IF;

  IF v_request.id IS NOT NULL THEN
    UPDATE public.requests SET note = trim(p_note), status = v_status,
      token = gen_random_uuid()::text,
      ticket_code = 'MF-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
      checked_in = false, checked_in_at = NULL, payment_status = NULL,
      created_at = now(), updated_at = now()
      WHERE id = v_request.id RETURNING * INTO v_request;
  ELSE
    INSERT INTO public.requests
      (event_id, user_id, note, status, token, ticket_code)
    VALUES
      (p_event_id, p_user_id, trim(p_note), v_status,
       gen_random_uuid()::text, 'MF-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)))
    RETURNING * INTO v_request;
  END IF;
  RETURN v_request;
END;
$$;

CREATE OR REPLACE FUNCTION public.mehfil_promote(p_event_id TEXT, p_join_mode TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_id TEXT;
BEGIN
  SELECT id INTO v_id FROM public.requests
    WHERE event_id = p_event_id AND status = 'waitlisted'
    ORDER BY created_at, id LIMIT 1 FOR UPDATE;
  IF v_id IS NOT NULL THEN
    UPDATE public.requests
      SET status = CASE WHEN p_join_mode = 'open' THEN 'approved' ELSE 'pending' END,
          updated_at = now()
      WHERE id = v_id;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.mehfil_cancel(p_event_id TEXT, p_user_id TEXT)
RETURNS public.requests LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_event public.events%ROWTYPE;
  v_request public.requests%ROWTYPE;
  v_was_approved BOOLEAN;
BEGIN
  SELECT * INTO v_event FROM public.events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Event not found'; END IF;
  IF v_event.status <> 'published' OR
     (v_event.date + v_event.time::time) <= (now() AT TIME ZONE 'Asia/Kolkata') THEN
    RAISE EXCEPTION 'Event is closed';
  END IF;
  SELECT * INTO v_request FROM public.requests
    WHERE event_id = p_event_id AND user_id = p_user_id FOR UPDATE;
  IF NOT FOUND OR v_request.status NOT IN ('pending', 'approved', 'waitlisted') THEN
    RAISE EXCEPTION 'Active reservation not found';
  END IF;
  IF v_request.checked_in THEN RAISE EXCEPTION 'Checked-in reservation cannot be cancelled'; END IF;
  v_was_approved := v_request.status = 'approved';
  UPDATE public.requests SET status = 'cancelled', token = gen_random_uuid()::text,
    ticket_code = NULL, updated_at = now()
    WHERE id = v_request.id RETURNING * INTO v_request;
  IF v_was_approved THEN PERFORM public.mehfil_promote(p_event_id, v_event.join_mode); END IF;
  RETURN v_request;
END;
$$;

CREATE OR REPLACE FUNCTION public.mehfil_decide(
  p_request_id TEXT, p_host_id TEXT, p_action TEXT
) RETURNS public.requests LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_event public.events%ROWTYPE;
  v_request public.requests%ROWTYPE;
  v_taken INTEGER;
  v_status TEXT;
BEGIN
  SELECT e.* INTO v_event FROM public.events e
    JOIN public.requests r ON r.event_id = e.id WHERE r.id = p_request_id FOR UPDATE OF e;
  IF NOT FOUND THEN RAISE EXCEPTION 'Reservation not found'; END IF;
  IF v_event.host_id <> p_host_id THEN RAISE EXCEPTION 'Only the host may decide'; END IF;
  IF v_event.status <> 'published' OR
     (v_event.date + v_event.time::time) <= (now() AT TIME ZONE 'Asia/Kolkata') THEN
    RAISE EXCEPTION 'Event is closed';
  END IF;
  SELECT * INTO v_request FROM public.requests WHERE id = p_request_id FOR UPDATE;
  IF p_action = 'approved' AND v_request.status = 'pending' THEN
    SELECT count(*) INTO v_taken FROM public.requests
      WHERE event_id = v_event.id AND status = 'approved';
    v_status := CASE WHEN v_taken < v_event.capacity - 1 THEN 'approved' ELSE 'waitlisted' END;
  ELSIF p_action = 'declined' AND v_request.status = 'pending' THEN
    v_status := 'declined';
  ELSIF p_action = 'removed' AND v_request.status = 'approved' AND NOT v_request.checked_in THEN
    v_status := 'removed';
  ELSE
    RAISE EXCEPTION 'Invalid reservation transition';
  END IF;
  UPDATE public.requests SET status = v_status,
    token = CASE WHEN v_status IN ('removed', 'declined') THEN gen_random_uuid()::text ELSE token END,
    ticket_code = CASE WHEN v_status IN ('removed', 'declined') THEN NULL ELSE ticket_code END,
    updated_at = now()
    WHERE id = p_request_id RETURNING * INTO v_request;
  IF p_action = 'removed' THEN PERFORM public.mehfil_promote(v_event.id, v_event.join_mode); END IF;
  RETURN v_request;
END;
$$;

CREATE OR REPLACE FUNCTION public.mehfil_check_in(
  p_event_id TEXT, p_host_id TEXT, p_pass TEXT
) RETURNS public.requests LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_event public.events%ROWTYPE;
  v_request public.requests%ROWTYPE;
BEGIN
  SELECT * INTO v_event FROM public.events WHERE id = p_event_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Event not found'; END IF;
  IF v_event.host_id <> p_host_id THEN RAISE EXCEPTION 'Only the host may check in'; END IF;
  IF v_event.status <> 'published' THEN RAISE EXCEPTION 'Event is closed'; END IF;
  IF v_event.date <> (now() AT TIME ZONE 'Asia/Kolkata')::date THEN
    RAISE EXCEPTION 'Check-in is available only on the event day';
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
  UPDATE public.events SET status = 'cancelled' WHERE id = p_event_id RETURNING * INTO v_event;
  UPDATE public.requests SET status = 'cancelled', token = gen_random_uuid()::text,
    ticket_code = NULL, updated_at = now()
    WHERE event_id = p_event_id AND status IN ('pending', 'approved', 'waitlisted');
  RETURN v_event;
END;
$$;

REVOKE ALL ON FUNCTION public.mehfil_reserve(TEXT,TEXT,TEXT),
  public.mehfil_promote(TEXT,TEXT), public.mehfil_cancel(TEXT,TEXT),
  public.mehfil_decide(TEXT,TEXT,TEXT), public.mehfil_check_in(TEXT,TEXT,TEXT),
  public.mehfil_cancel_event(TEXT,TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mehfil_reserve(TEXT,TEXT,TEXT),
  public.mehfil_cancel(TEXT,TEXT), public.mehfil_decide(TEXT,TEXT,TEXT),
  public.mehfil_check_in(TEXT,TEXT,TEXT), public.mehfil_cancel_event(TEXT,TEXT)
  TO service_role;

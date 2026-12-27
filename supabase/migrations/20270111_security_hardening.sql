-- Q4 security hardening (apply after 20270110_razorpay_gateway.sql). Safe to run more than once.
--  1. Keyed rate-limit log (HMAC-hashed IP / recipient keys, purged after 2 days) + atomic RPC.
--  2. Update mehfil_run_scheduled() to purge expired rate_limit_log rows.
--  3. Enforce host_verified = true atomically inside mehfil_edit_event().
--  4. Add mehfil_check_in_request() so host/window checks run before reading public.requests.
--  5. Fix mehfil_claim_friend() lock order (events -> requests) and re-check host/inviter blocks
--     and age requirements inside the transaction.

-- 1. Keyed rate-limit log for anonymous IP limits and recipient-level caps (no FK to public.users).
CREATE TABLE IF NOT EXISTS public.rate_limit_log (
  bucket TEXT NOT NULL,
  key_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_rate_limit_log_recent ON public.rate_limit_log(bucket, key_hash, created_at DESC);
ALTER TABLE public.rate_limit_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rate_limit_log FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.rate_limit_log TO service_role;

CREATE OR REPLACE FUNCTION public.mehfil_take_keyed_action(
  p_bucket TEXT, p_key_hash TEXT, p_max INTEGER, p_window_seconds INTEGER
) RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF p_bucket IS NULL OR p_key_hash IS NULL OR p_max IS NULL OR p_window_seconds IS NULL
     OR p_max <= 0 OR p_window_seconds <= 0 THEN
    RETURN false;
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('limit:' || p_bucket || ':' || p_key_hash, 0)
  );
  IF (SELECT count(*) FROM (
        SELECT 1 FROM public.rate_limit_log
        WHERE bucket = p_bucket
          AND key_hash = p_key_hash
          AND created_at > now() - pg_catalog.make_interval(secs => p_window_seconds)
        LIMIT p_max) recent) >= p_max THEN
    RETURN false;
  END IF;
  INSERT INTO public.rate_limit_log (bucket, key_hash) VALUES (p_bucket, p_key_hash);
  RETURN true;
END;
$$;

-- 2. Carry forward 20270110_razorpay_gateway.sql's schedule and purge old rate_limit_log rows.
CREATE OR REPLACE FUNCTION public.mehfil_run_scheduled()
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  PERFORM public.mehfil_queue_reminders();
  PERFORM public.mehfil_payment_deadlines();
  PERFORM public.mehfil_purge_room_messages();
  DELETE FROM public.notifications
    WHERE created_at < now() - interval '120 days' AND email_status IN ('sent', 'skipped', 'failed');
  DELETE FROM public.retired_identities WHERE retired_at < now() - interval '180 days';
  DELETE FROM public.action_log WHERE created_at < now() - interval '2 days';
  DELETE FROM public.rate_limit_log WHERE created_at < now() - interval '2 days';
  DELETE FROM public.gateway_events WHERE received_at < now() - interval '30 days';
  DELETE FROM public.verification_sessions WHERE expires_at < now() - interval '1 day';
  IF public.mehfil_payment_work_exists() THEN PERFORM public.mehfil_wake('/api/v1/payments/sync/'); END IF;
  IF EXISTS (SELECT 1 FROM public.notifications WHERE email_status = 'pending' AND email_send_after <= now()) THEN
    PERFORM public.mehfil_wake('/api/v1/notifications/send/');
  END IF;
END;
$$;

-- 3. Enforce host_verified = true atomically on event edits (carries forward 20270110).
CREATE OR REPLACE FUNCTION public.mehfil_edit_event(p_event_id TEXT, p_host_id TEXT, p_patch JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_old public.events%ROWTYPE;
  v_new public.events%ROWTYPE;
  v_active INTEGER;
  v_changed TEXT[] := '{}';
  v_told INTEGER := 0;
BEGIN
  SELECT * INTO v_old FROM public.events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Event not found'; END IF;
  IF v_old.host_id <> p_host_id THEN RAISE EXCEPTION 'Only the host may edit'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_host_id AND host_verified IS TRUE) THEN
    RAISE EXCEPTION 'Host verification required';
  END IF;
  IF v_old.status <> 'published' OR (v_old.date + v_old.time::time) <= (now() AT TIME ZONE 'Asia/Kolkata') THEN
    RAISE EXCEPTION 'Event is closed';
  END IF;

  v_new := jsonb_populate_record(v_old, p_patch);
  -- What a gathering is and who runs it never change through an edit.
  v_new.id := v_old.id; v_new.host_id := v_old.host_id; v_new.status := v_old.status; v_new.created_at := v_old.created_at;

  SELECT count(*) INTO v_active FROM public.requests
    WHERE event_id = p_event_id AND status IN ('pending', 'approved', 'waitlisted');
  IF v_new.capacity - 1 < public.mehfil_taken(p_event_id) THEN
    RAISE EXCEPTION 'Places can''t go below the guests already confirmed';
  END IF;
  IF v_active > 0 AND coalesce(v_new.price_inr, 0) > coalesce(v_old.price_inr, 0) THEN
    RAISE EXCEPTION 'The price can''t go up once guests have joined';
  END IF;
  IF v_active > 0 AND (v_new.min_age IS DISTINCT FROM v_old.min_age OR v_new.adults_only IS DISTINCT FROM v_old.adults_only
      OR v_new.students_only IS DISTINCT FROM v_old.students_only OR v_new.women_only IS DISTINCT FROM v_old.women_only) THEN
    RAISE EXCEPTION 'Who can join can''t change once guests have joined';
  END IF;
  IF v_active > 0 AND v_new.payment_mode IS DISTINCT FROM v_old.payment_mode THEN
    RAISE EXCEPTION 'How guests pay can''t change once people have asked to join';
  END IF;
  IF v_active > 0 AND v_new.questions IS DISTINCT FROM v_old.questions THEN
    RAISE EXCEPTION 'Questions can''t change once guests have asked to join';
  END IF;
  IF (v_new.date + v_new.time::time) <= (now() AT TIME ZONE 'Asia/Kolkata') THEN
    RAISE EXCEPTION 'Choose an upcoming event time';
  END IF;

  UPDATE public.events SET
    title = v_new.title, category = v_new.category, description = v_new.description, rules = v_new.rules,
    photo_url = v_new.photo_url, meeting_point = v_new.meeting_point, includes = v_new.includes,
    join_mode = v_new.join_mode, friends_welcome = v_new.friends_welcome, questions = v_new.questions,
    date = v_new.date, time = v_new.time, end_time = v_new.end_time,
    city = v_new.city, area = v_new.area, address = v_new.address, latitude = v_new.latitude, longitude = v_new.longitude,
    capacity = v_new.capacity, price_inr = v_new.price_inr, payment_mode = v_new.payment_mode,
    min_age = v_new.min_age, adults_only = v_new.adults_only, students_only = v_new.students_only, women_only = v_new.women_only,
    color = v_new.color, symbol = v_new.symbol
    WHERE id = p_event_id;

  IF (v_new.date, v_new.time, v_new.end_time) IS DISTINCT FROM (v_old.date, v_old.time, v_old.end_time) THEN
    v_changed := v_changed || 'when'::text;
  END IF;
  IF (v_new.city, v_new.area, v_new.address, v_new.latitude, v_new.longitude) IS DISTINCT FROM
     (v_old.city, v_old.area, v_old.address, v_old.latitude, v_old.longitude) THEN
    v_changed := v_changed || 'where'::text;
  END IF;
  IF cardinality(v_changed) > 0 THEN
    INSERT INTO public.notifications (user_id, event_id, kind, data)
    SELECT r.user_id, p_event_id, 'gathering_changed', public.mehfil_event_facts(v_new) || jsonb_build_object(
      'changed', to_jsonb(v_changed),
      'previousDate', v_old.date, 'previousTime', v_old.time, 'previousArea', v_old.area, 'previousCity', v_old.city)
    FROM public.requests r WHERE r.event_id = p_event_id AND r.status IN ('pending', 'approved', 'waitlisted');
    GET DIAGNOSTICS v_told = ROW_COUNT;
  END IF;
  IF v_new.capacity > v_old.capacity THEN PERFORM public.mehfil_promote(p_event_id, v_new.join_mode); END IF;

  RETURN jsonb_build_object('changed', to_jsonb(v_changed), 'told', v_told);
END;
$$;

-- 4. Door check-in by requestId: verify event ownership, status and window before reading requests.
CREATE OR REPLACE FUNCTION public.mehfil_check_in_request(
  p_event_id TEXT, p_host_id TEXT, p_request_id TEXT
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
    WHERE id = p_request_id AND event_id = p_event_id
    FOR UPDATE;
  IF NOT FOUND OR v_request.status <> 'approved' THEN RAISE EXCEPTION 'Invalid pass'; END IF;
  IF v_request.checked_in THEN RAISE EXCEPTION 'Pass already used'; END IF;
  UPDATE public.requests SET checked_in = true, checked_in_at = now(), updated_at = now()
    WHERE id = v_request.id RETURNING * INTO v_request;
  RETURN v_request;
END;
$$;

-- 5. +1 claim: lock events before requests, re-check host + inviter blocks and age atomically.
CREATE OR REPLACE FUNCTION public.mehfil_claim_friend(p_token TEXT, p_user_id TEXT)
RETURNS public.requests LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_event_id TEXT;
  v_inviter public.requests%ROWTYPE;
  v_event public.events%ROWTYPE;
  v_existing public.requests%ROWTYPE;
  v_friend public.requests%ROWTYPE;
  v_required_age INTEGER;
  v_dob DATE;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{40}$' THEN
    RAISE EXCEPTION 'This invite has already been used or is no longer valid';
  END IF;
  SELECT event_id INTO v_event_id FROM public.requests WHERE friend_token = p_token;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This invite has already been used or is no longer valid';
  END IF;
  -- Lock in canonical order (events -> requests) to avoid ABBA deadlocks.
  SELECT * INTO v_event FROM public.events WHERE id = v_event_id FOR UPDATE;
  IF NOT FOUND OR v_event.status <> 'published' OR
     (v_event.date + v_event.time::time) <= (now() AT TIME ZONE 'Asia/Kolkata') THEN
    RAISE EXCEPTION 'Event is closed';
  END IF;
  SELECT * INTO v_inviter FROM public.requests WHERE friend_token = p_token FOR UPDATE;
  IF NOT FOUND OR v_inviter.event_id <> v_event.id OR v_inviter.seats <> 2
     OR v_inviter.status NOT IN ('pending', 'approved', 'waitlisted') THEN
    RAISE EXCEPTION 'This invite has already been used or is no longer valid';
  END IF;
  IF p_user_id = v_inviter.user_id THEN RAISE EXCEPTION 'You can''t be your own +1'; END IF;
  IF p_user_id = v_event.host_id THEN RAISE EXCEPTION 'Host cannot reserve own event'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.blocks b
    WHERE (b.blocker_id = p_user_id AND b.blocked_id IN (v_event.host_id, v_inviter.user_id))
       OR (b.blocked_id = p_user_id AND b.blocker_id IN (v_event.host_id, v_inviter.user_id))
  ) THEN
    RAISE EXCEPTION 'This gathering isn''t available to you';
  END IF;
  v_required_age := greatest(coalesce(v_event.min_age, 0), CASE WHEN v_event.adults_only THEN 18 ELSE 0 END);
  IF v_required_age > 0 THEN
    SELECT dob INTO v_dob FROM public.users WHERE id = p_user_id;
    IF v_dob IS NULL THEN RAISE EXCEPTION 'Add your date of birth before accepting'; END IF;
    IF extract(year from pg_catalog.age(v_event.date, v_dob))::int < v_required_age THEN
      RAISE EXCEPTION 'Age requirement is not met';
    END IF;
  END IF;
  SELECT * INTO v_existing FROM public.requests WHERE event_id = v_event.id AND user_id = p_user_id FOR UPDATE;
  IF FOUND AND v_existing.status IN ('pending', 'approved', 'waitlisted') THEN
    RAISE EXCEPTION 'You already have a place or a request for this gathering';
  END IF;
  IF FOUND THEN
    UPDATE public.requests SET note = 'Coming as a friend', status = v_inviter.status, seats = 0,
      companion_of = v_inviter.id, friend_token = NULL, answers = '[]'::jsonb,
      token = gen_random_uuid()::text,
      ticket_code = 'MF-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
      checked_in = false, checked_in_at = NULL, payment_status = v_inviter.payment_status,
      created_at = now(), updated_at = now()
      WHERE id = v_existing.id RETURNING * INTO v_friend;
  ELSE
    INSERT INTO public.requests (event_id, user_id, note, status, token, ticket_code, payment_status, seats, companion_of)
    VALUES (v_event.id, p_user_id, 'Coming as a friend', v_inviter.status, gen_random_uuid()::text,
      'MF-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)), v_inviter.payment_status, 0, v_inviter.id)
    RETURNING * INTO v_friend;
  END IF;
  UPDATE public.requests SET friend_token = NULL, updated_at = now() WHERE id = v_inviter.id;
  RETURN v_friend;
END;
$$;

REVOKE ALL ON FUNCTION public.mehfil_take_keyed_action(TEXT, TEXT, INTEGER, INTEGER),
  public.mehfil_run_scheduled(),
  public.mehfil_edit_event(TEXT, TEXT, JSONB),
  public.mehfil_check_in_request(TEXT, TEXT, TEXT),
  public.mehfil_claim_friend(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mehfil_take_keyed_action(TEXT, TEXT, INTEGER, INTEGER),
  public.mehfil_run_scheduled(),
  public.mehfil_edit_event(TEXT, TEXT, JSONB),
  public.mehfil_check_in_request(TEXT, TEXT, TEXT),
  public.mehfil_claim_friend(TEXT, TEXT) TO service_role;


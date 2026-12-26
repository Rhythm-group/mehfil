-- Editing a published gathering, and deleting an account. Safe to run more than once.

-- ---------------------------------------------------------------------------
-- 1. Safety records outlive the accounts they mention. Reports keep a short note of what they
--    were about when the gathering or person is deleted.
-- ---------------------------------------------------------------------------
ALTER TABLE public.reports ADD COLUMN IF NOT EXISTS subject_note TEXT;
ALTER TABLE public.reports ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE public.reports DROP CONSTRAINT IF EXISTS reports_user_id_fkey;
ALTER TABLE public.reports ADD CONSTRAINT reports_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;
ALTER TABLE public.reports DROP CONSTRAINT IF EXISTS reports_event_id_fkey;
ALTER TABLE public.reports ADD CONSTRAINT reports_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE SET NULL;
ALTER TABLE public.reports DROP CONSTRAINT IF EXISTS reports_target_user_id_fkey;
ALTER TABLE public.reports ADD CONSTRAINT reports_target_user_id_fkey FOREIGN KEY (target_user_id) REFERENCES public.users(id) ON DELETE SET NULL;
ALTER TABLE public.reports DROP CONSTRAINT IF EXISTS reports_has_subject;
ALTER TABLE public.reports ADD CONSTRAINT reports_has_subject
  CHECK (event_id IS NOT NULL OR target_user_id IS NOT NULL OR subject_note IS NOT NULL);

-- Notices outlive their gathering too: a deleted host's guests must still get the cancellation
-- notice. The notice carries the gathering's title and date; with no gathering it leads to Discover.
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_event_id_fkey;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE SET NULL;

-- ---------------------------------------------------------------------------
-- 2. A deleted host's one-way identity code is kept for 180 days, so someone removed for safety
--    reasons can't delete their account and verify again as a new host straight away.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.retired_identities (
  id_hash TEXT PRIMARY KEY,
  retired_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.retired_identities ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.retired_identities FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.retired_identities TO service_role;

-- ---------------------------------------------------------------------------
-- 3. Editing a published gathering. Once anyone has asked to join: places can't go below those
--    taken, the price can't go up, and who can join and the questions stay as they were. Guests
--    with a request are told when the date, time or place changes. More places move the waitlist up.
-- ---------------------------------------------------------------------------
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
    capacity = v_new.capacity, price_inr = v_new.price_inr,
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

-- ---------------------------------------------------------------------------
-- 4. Deleting an account, all or nothing: upcoming gatherings they host are cancelled (guests are
--    told), their own places are given up (the waitlist moves up), safety reports are kept with a
--    note, a host's identity code is retired for 180 days, then everything else of theirs is deleted.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mehfil_delete_account(p_user_id TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMP := now() AT TIME ZONE 'Asia/Kolkata';
  v_event RECORD;
  v_request RECORD;
  v_cancelled INTEGER := 0;
  v_released INTEGER := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_user_id) THEN RAISE EXCEPTION 'Account not found'; END IF;

  FOR v_event IN SELECT id FROM public.events
    WHERE host_id = p_user_id AND status = 'published' AND (date + time::time) > v_now FOR UPDATE
  LOOP
    IF EXISTS (SELECT 1 FROM public.requests WHERE event_id = v_event.id AND checked_in) THEN
      RAISE EXCEPTION 'A gathering you host has guests checked in. Delete your account after it ends.';
    END IF;
    PERFORM public.mehfil_cancel_event(v_event.id, p_user_id);
    v_cancelled := v_cancelled + 1;
  END LOOP;

  FOR v_request IN SELECT r.event_id FROM public.requests r JOIN public.events e ON e.id = r.event_id
    WHERE r.user_id = p_user_id AND r.status IN ('pending', 'approved', 'waitlisted') AND NOT r.checked_in
      AND e.status = 'published' AND (e.date + e.time::time) > v_now
  LOOP
    PERFORM public.mehfil_cancel(v_request.event_id, p_user_id);
    v_released := v_released + 1;
  END LOOP;

  UPDATE public.reports SET subject_note = coalesce(subject_note || ' ', '') || 'The reported person deleted their account on ' || to_char(v_now, 'YYYY-MM-DD') || '.'
    WHERE target_user_id = p_user_id;
  UPDATE public.reports r SET subject_note = coalesce(r.subject_note || ' ', '') || 'About the gathering "' || e.title || '" on ' || e.date || ', whose host deleted their account.'
    FROM public.events e WHERE r.event_id = e.id AND e.host_id = p_user_id;

  INSERT INTO public.retired_identities (id_hash)
    SELECT id_hash FROM public.host_verifications WHERE user_id = p_user_id AND id_hash IS NOT NULL
    ON CONFLICT (id_hash) DO UPDATE SET retired_at = now();

  DELETE FROM public.users WHERE id = p_user_id;
  RETURN jsonb_build_object('cancelledGatherings', v_cancelled, 'releasedPlaces', v_released);
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. The schedule also forgets retired identity codes after 180 days.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mehfil_run_scheduled()
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_url TEXT;
  v_secret TEXT;
BEGIN
  PERFORM public.mehfil_queue_reminders();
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

REVOKE ALL ON FUNCTION public.mehfil_edit_event(TEXT, TEXT, JSONB), public.mehfil_delete_account(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mehfil_edit_event(TEXT, TEXT, JSONB), public.mehfil_delete_account(TEXT) TO service_role;

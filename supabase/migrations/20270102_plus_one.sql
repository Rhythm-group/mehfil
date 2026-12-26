-- Bringing a friend (+1). The friend joins with their own Mehfil account through a link.
-- A party is counted on the guest who asked: their request holds 2 seats, before and after the
-- friend accepts; the friend's own request (companion_of) holds 0 seats and always follows the
-- status of the guest who invited them. Safe to run more than once.

ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS seats INTEGER NOT NULL DEFAULT 1;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS companion_of TEXT REFERENCES public.requests(id) ON DELETE CASCADE;
-- The link the guest sends their friend, until the friend accepts.
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS friend_token TEXT UNIQUE;
DO $$ BEGIN
  ALTER TABLE public.requests ADD CONSTRAINT requests_party_seats
    CHECK ((companion_of IS NULL AND seats IN (1, 2)) OR (companion_of IS NOT NULL AND seats = 0));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS idx_requests_companion ON public.requests(companion_of) WHERE companion_of IS NOT NULL;

-- Places taken at a gathering: confirmed seats, so a guest with a friend counts twice.
CREATE OR REPLACE FUNCTION public.mehfil_taken(p_event_id TEXT)
RETURNS INTEGER LANGUAGE sql STABLE SET search_path = ''
AS $$
  SELECT coalesce(sum(seats), 0)::int FROM public.requests WHERE event_id = p_event_id AND status = 'approved';
$$;

-- 1. Asking to join, alone or with a friend.
DROP FUNCTION IF EXISTS public.mehfil_reserve(TEXT, TEXT, TEXT);
CREATE OR REPLACE FUNCTION public.mehfil_reserve(
  p_event_id TEXT, p_user_id TEXT, p_note TEXT, p_seats INTEGER DEFAULT 1
) RETURNS public.requests
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_event public.events%ROWTYPE;
  v_request public.requests%ROWTYPE;
  v_status TEXT;
  v_payment TEXT;
  v_token TEXT;
BEGIN
  IF length(trim(p_note)) < 1 OR length(p_note) > 1000 THEN RAISE EXCEPTION 'Invalid note'; END IF;
  IF p_seats NOT IN (1, 2) THEN RAISE EXCEPTION 'Invalid party size'; END IF;
  SELECT * INTO v_event FROM public.events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Event not found'; END IF;
  IF v_event.status <> 'published' OR
     (v_event.date + v_event.time::time) <= (now() AT TIME ZONE 'Asia/Kolkata') THEN
    RAISE EXCEPTION 'Event is closed';
  END IF;
  IF v_event.host_id = p_user_id THEN RAISE EXCEPTION 'Host cannot reserve own event'; END IF;
  IF p_seats = 2 AND NOT v_event.friends_welcome THEN RAISE EXCEPTION 'This gathering is one person per request'; END IF;
  v_payment := CASE WHEN coalesce(v_event.price_inr, 0) > 0 THEN 'pay-at-venue' ELSE NULL END;

  SELECT * INTO v_request FROM public.requests
    WHERE event_id = p_event_id AND user_id = p_user_id FOR UPDATE;
  IF FOUND AND v_request.status <> 'cancelled' THEN RETURN v_request; END IF;

  -- A party is never split: if both can't fit, both join the waitlist.
  IF public.mehfil_taken(p_event_id) + p_seats > v_event.capacity - 1 THEN
    v_status := 'waitlisted';
  ELSIF v_event.join_mode = 'approval' THEN
    v_status := 'pending';
  ELSE
    v_status := 'approved';
  END IF;
  v_token := CASE WHEN p_seats = 2 THEN replace(gen_random_uuid()::text, '-', '') || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8) END;

  IF v_request.id IS NOT NULL THEN
    UPDATE public.requests SET note = trim(p_note), status = v_status,
      token = gen_random_uuid()::text,
      ticket_code = 'MF-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
      checked_in = false, checked_in_at = NULL, payment_status = v_payment,
      seats = p_seats, companion_of = NULL, friend_token = v_token,
      created_at = now(), updated_at = now()
      WHERE id = v_request.id RETURNING * INTO v_request;
  ELSE
    INSERT INTO public.requests
      (event_id, user_id, note, status, token, ticket_code, payment_status, seats, friend_token)
    VALUES
      (p_event_id, p_user_id, trim(p_note), v_status,
       gen_random_uuid()::text, 'MF-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)), v_payment, p_seats, v_token)
    RETURNING * INTO v_request;
  END IF;
  RETURN v_request;
END;
$$;

-- 2. When places free up: the earliest waitlisted request that fits, then the next (open
--    gatherings); approval gatherings move one request to the host for review.
CREATE OR REPLACE FUNCTION public.mehfil_promote(p_event_id TEXT, p_join_mode TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_capacity INTEGER;
  v_id TEXT;
BEGIN
  SELECT capacity INTO v_capacity FROM public.events WHERE id = p_event_id;
  LOOP
    SELECT id INTO v_id FROM public.requests
      WHERE event_id = p_event_id AND status = 'waitlisted' AND companion_of IS NULL
        AND seats <= v_capacity - 1 - public.mehfil_taken(p_event_id)
      ORDER BY created_at, id LIMIT 1 FOR UPDATE;
    EXIT WHEN v_id IS NULL;
    UPDATE public.requests
      SET status = CASE WHEN p_join_mode = 'open' THEN 'approved' ELSE 'pending' END, updated_at = now()
      WHERE id = v_id;
    EXIT WHEN p_join_mode <> 'open';
    v_id := NULL;
  END LOOP;
END;
$$;

-- 3. Cancelling. A friend leaving frees one place; the guest who invited them keeps theirs.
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
  IF v_request.companion_of IS NOT NULL THEN
    UPDATE public.requests SET seats = 1, updated_at = now() WHERE id = v_request.companion_of AND seats = 2;
  END IF;
  UPDATE public.requests SET status = 'cancelled', token = gen_random_uuid()::text,
    ticket_code = NULL, friend_token = NULL, updated_at = now()
    WHERE id = v_request.id RETURNING * INTO v_request;
  IF v_was_approved THEN PERFORM public.mehfil_promote(p_event_id, v_event.join_mode); END IF;
  RETURN v_request;
END;
$$;

-- 4. The host's decision is made once per party, on the guest who asked. A friend can be removed
--    on their own, which frees their place.
CREATE OR REPLACE FUNCTION public.mehfil_decide(
  p_request_id TEXT, p_host_id TEXT, p_action TEXT
) RETURNS public.requests LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_event public.events%ROWTYPE;
  v_request public.requests%ROWTYPE;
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
  IF v_request.companion_of IS NOT NULL AND p_action <> 'removed' THEN
    RAISE EXCEPTION 'Decide on the guest who invited them';
  END IF;
  IF p_action = 'approved' AND v_request.status = 'pending' THEN
    v_status := CASE WHEN public.mehfil_taken(v_event.id) + v_request.seats <= v_event.capacity - 1 THEN 'approved' ELSE 'waitlisted' END;
  ELSIF p_action = 'declined' AND v_request.status = 'pending' THEN
    v_status := 'declined';
  ELSIF p_action = 'removed' AND v_request.status = 'approved' AND NOT v_request.checked_in THEN
    v_status := 'removed';
  ELSE
    RAISE EXCEPTION 'Invalid reservation transition';
  END IF;
  IF p_action = 'removed' AND v_request.companion_of IS NOT NULL THEN
    UPDATE public.requests SET seats = 1, updated_at = now() WHERE id = v_request.companion_of AND seats = 2;
  END IF;
  UPDATE public.requests SET status = v_status,
    token = CASE WHEN v_status IN ('removed', 'declined') THEN gen_random_uuid()::text ELSE token END,
    ticket_code = CASE WHEN v_status IN ('removed', 'declined') THEN NULL ELSE ticket_code END,
    friend_token = CASE WHEN v_status IN ('removed', 'declined') THEN NULL ELSE friend_token END,
    updated_at = now()
    WHERE id = p_request_id RETURNING * INTO v_request;
  IF p_action = 'removed' THEN PERFORM public.mehfil_promote(v_event.id, v_event.join_mode); END IF;
  RETURN v_request;
END;
$$;

-- 5. A friend's request follows the guest who invited them (accepted, waitlisted, declined,
--    removed, cancelled). A friend who already left, or was checked in, is not changed.
CREATE OR REPLACE FUNCTION public.mehfil_sync_companions()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.requests SET status = NEW.status,
    token = CASE WHEN NEW.status IN ('removed', 'declined', 'cancelled') THEN gen_random_uuid()::text ELSE token END,
    ticket_code = CASE WHEN NEW.status IN ('removed', 'declined', 'cancelled') THEN NULL ELSE ticket_code END,
    updated_at = now()
    WHERE companion_of = NEW.id AND status IS DISTINCT FROM NEW.status
      AND status NOT IN ('cancelled', 'removed') AND NOT checked_in;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS mehfil_sync_companions ON public.requests;
CREATE TRIGGER mehfil_sync_companions AFTER UPDATE OF status ON public.requests
  FOR EACH ROW WHEN (NEW.companion_of IS NULL AND NEW.status IS DISTINCT FROM OLD.status)
  EXECUTE FUNCTION public.mehfil_sync_companions();

-- 6. The friend accepts with their own account.
CREATE OR REPLACE FUNCTION public.mehfil_claim_friend(p_token TEXT, p_user_id TEXT)
RETURNS public.requests LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_inviter public.requests%ROWTYPE;
  v_event public.events%ROWTYPE;
  v_existing public.requests%ROWTYPE;
  v_friend public.requests%ROWTYPE;
BEGIN
  SELECT * INTO v_inviter FROM public.requests WHERE friend_token = p_token FOR UPDATE;
  IF NOT FOUND OR v_inviter.seats <> 2 OR v_inviter.status NOT IN ('pending', 'approved', 'waitlisted') THEN
    RAISE EXCEPTION 'This invite has already been used or is no longer valid';
  END IF;
  SELECT * INTO v_event FROM public.events WHERE id = v_inviter.event_id FOR UPDATE;
  IF v_event.status <> 'published' OR
     (v_event.date + v_event.time::time) <= (now() AT TIME ZONE 'Asia/Kolkata') THEN
    RAISE EXCEPTION 'Event is closed';
  END IF;
  IF p_user_id = v_inviter.user_id THEN RAISE EXCEPTION 'You can''t be your own +1'; END IF;
  IF p_user_id = v_event.host_id THEN RAISE EXCEPTION 'Host cannot reserve own event'; END IF;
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

-- 7. The guest drops a +1 nobody has accepted yet, freeing that place.
CREATE OR REPLACE FUNCTION public.mehfil_drop_friend(p_event_id TEXT, p_user_id TEXT)
RETURNS public.requests LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_event public.events%ROWTYPE;
  v_request public.requests%ROWTYPE;
BEGIN
  SELECT * INTO v_event FROM public.events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Event not found'; END IF;
  IF v_event.status <> 'published' OR
     (v_event.date + v_event.time::time) <= (now() AT TIME ZONE 'Asia/Kolkata') THEN
    RAISE EXCEPTION 'Event is closed';
  END IF;
  SELECT * INTO v_request FROM public.requests
    WHERE event_id = p_event_id AND user_id = p_user_id AND companion_of IS NULL FOR UPDATE;
  IF NOT FOUND OR v_request.seats <> 2 OR v_request.friend_token IS NULL
     OR v_request.status NOT IN ('pending', 'approved', 'waitlisted') THEN
    RAISE EXCEPTION 'No open +1 invite to remove';
  END IF;
  UPDATE public.requests SET seats = 1, friend_token = NULL, updated_at = now()
    WHERE id = v_request.id RETURNING * INTO v_request;
  IF v_request.status = 'approved' THEN PERFORM public.mehfil_promote(p_event_id, v_event.join_mode); END IF;
  RETURN v_request;
END;
$$;

-- 8. Notices: friends get their own; hosts aren't asked to decide on friends; places count seats.
CREATE OR REPLACE FUNCTION public.mehfil_queue_request_notice()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_event public.events%ROWTYPE;
  v_old TEXT := CASE WHEN TG_OP = 'UPDATE' THEN OLD.status END;
  v_facts JSONB;
  v_kind TEXT;
  v_inviter public.requests%ROWTYPE;
  v_name TEXT;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status
     AND NEW.companion_of IS NOT DISTINCT FROM OLD.companion_of THEN RETURN NEW; END IF;
  SELECT * INTO v_event FROM public.events WHERE id = NEW.event_id;
  v_facts := public.mehfil_event_facts(v_event);
  IF NEW.companion_of IS NOT NULL THEN
    SELECT * INTO v_inviter FROM public.requests WHERE id = NEW.companion_of;
    v_facts := v_facts || jsonb_build_object('inviterName', (SELECT split_part(name, ' ', 1) FROM public.users WHERE id = v_inviter.user_id));
  END IF;

  -- A friend has just accepted the invite: tell the guest who invited them.
  IF NEW.companion_of IS NOT NULL AND (TG_OP = 'INSERT' OR OLD.companion_of IS DISTINCT FROM NEW.companion_of) THEN
    SELECT split_part(name, ' ', 1) INTO v_name FROM public.users WHERE id = NEW.user_id;
    PERFORM public.mehfil_notify(v_inviter.user_id, NEW.event_id, 'friend_claimed', v_facts || jsonb_build_object('friendName', v_name));
  END IF;

  -- To the guest.
  v_kind := CASE
    WHEN NEW.status = 'cancelled' AND v_event.status = 'cancelled' THEN 'cancelled'
    -- A friend whose place ended because the guest who invited them left or was removed.
    WHEN NEW.companion_of IS NOT NULL AND NEW.status IN ('cancelled', 'removed', 'declined')
      AND v_inviter.status IN ('cancelled', 'removed', 'declined') THEN 'companion_cancelled'
    WHEN NEW.status = 'pending' AND NEW.companion_of IS NOT NULL THEN 'friend_pending'
    WHEN NEW.status = 'pending' AND v_old = 'waitlisted' THEN 'waitlist_review'
    WHEN NEW.status = 'pending' THEN 'request_received'
    WHEN NEW.status = 'approved' AND v_old = 'waitlisted' THEN 'promoted'
    WHEN NEW.status = 'approved' THEN 'approved'
    WHEN NEW.status = 'waitlisted' THEN 'waitlisted'
    WHEN NEW.status = 'declined' THEN 'declined'
    WHEN NEW.status = 'removed' THEN 'removed'
  END;
  IF v_kind IS NOT NULL THEN
    PERFORM public.mehfil_notify(NEW.user_id, NEW.event_id, v_kind, v_facts, v_kind <> 'request_received');
  END IF;

  -- To the host. Friends never need a decision of their own.
  IF NEW.status = 'pending' AND NEW.companion_of IS NULL THEN
    UPDATE public.notifications
      SET data = jsonb_set(data, '{count}', to_jsonb(coalesce((data->>'count')::int, 1) + 1)), read_at = NULL
      WHERE user_id = v_event.host_id AND event_id = NEW.event_id AND kind = 'host_new_request' AND email_status = 'pending';
    IF NOT FOUND THEN
      PERFORM public.mehfil_notify(v_event.host_id, NEW.event_id, 'host_new_request',
        v_facts || jsonb_build_object('count', 1), true, NULL, now() + interval '10 minutes');
    END IF;
  ELSIF NEW.status = 'cancelled' AND v_old = 'approved' AND v_event.status = 'published' THEN
    PERFORM public.mehfil_notify(v_event.host_id, NEW.event_id, 'host_guest_cancelled',
      v_facts || jsonb_build_object('guestName', (SELECT split_part(name, ' ', 1) FROM public.users WHERE id = NEW.user_id)));
  ELSIF NEW.status = 'approved' AND public.mehfil_taken(NEW.event_id) >= v_event.capacity - 1 THEN
    PERFORM public.mehfil_notify(v_event.host_id, NEW.event_id, 'host_full', v_facts, true, 'host_full:' || NEW.event_id);
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'mehfil notification not queued: %', SQLERRM;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS mehfil_request_notice ON public.requests;
CREATE TRIGGER mehfil_request_notice AFTER INSERT OR UPDATE OF status, companion_of ON public.requests
  FOR EACH ROW EXECUTE FUNCTION public.mehfil_queue_request_notice();

-- 9. Listings count seats too.
CREATE OR REPLACE FUNCTION public.mehfil_listing_facts(p_event_ids TEXT[])
RETURNS TABLE (event_id TEXT, taken INT, host_name TEXT, host_avatar TEXT, host_verified BOOLEAN, hosted INT, rating NUMERIC, rating_count INT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  WITH ev AS (SELECT id, host_id FROM public.events WHERE id = ANY(p_event_ids)),
  hosts AS (SELECT DISTINCT host_id FROM ev),
  today AS (SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date AS d),
  taken AS (
    SELECT r.event_id, sum(r.seats)::int AS n FROM public.requests r JOIN ev ON ev.id = r.event_id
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

REVOKE ALL ON FUNCTION public.mehfil_reserve(TEXT, TEXT, TEXT, INTEGER), public.mehfil_claim_friend(TEXT, TEXT),
  public.mehfil_drop_friend(TEXT, TEXT), public.mehfil_taken(TEXT), public.mehfil_promote(TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mehfil_reserve(TEXT, TEXT, TEXT, INTEGER), public.mehfil_claim_friend(TEXT, TEXT),
  public.mehfil_drop_friend(TEXT, TEXT), public.mehfil_taken(TEXT) TO service_role;

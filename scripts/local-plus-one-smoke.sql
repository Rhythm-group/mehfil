-- +1 checks: seats, waitlist fit, friends following their inviter, claiming and dropping.
-- Run only against a disposable local database, after scripts/local-supabase-bootstrap.sql and every migration.
INSERT INTO public.users (id, phone, name, email, verified, host_verified) VALUES
  ('f-host', '9400000001', 'Mira Kapoor', 'host@example.test', true, true),
  ('f-a', '9400000002', 'Aanya Rao', 'a@example.test', true, false),
  ('f-b', '9400000003', 'Kabir Shah', 'b@example.test', true, false),
  ('f-c', '9400000004', 'Zoya Ali', 'c@example.test', true, false),
  ('f-d', '9400000005', 'Dev Iyer', 'd@example.test', true, false),
  ('f-friend', '9400000006', 'Riya Sen', 'r@example.test', true, false),
  ('f-friend2', '9400000007', 'Om Patil', 'o@example.test', true, false);

-- Open gathering, 3 guest places (capacity 4 includes the host), friends welcome. Plus one that isn't.
INSERT INTO public.events (id, title, category, area, city, date, time, end_time, capacity, host_id, description, address, join_mode, friends_welcome)
VALUES
  ('f-open', 'Board games', 'Games', 'Kothrud', 'Pune', (now() AT TIME ZONE 'Asia/Kolkata')::date + 2, '18:00', '20:00', 4, 'f-host', 'Games.', 'Private', 'open', true),
  ('f-solo', 'Quiet reading', 'Books', 'Kothrud', 'Pune', (now() AT TIME ZONE 'Asia/Kolkata')::date + 2, '18:00', '20:00', 4, 'f-host', 'Books.', 'Private', 'open', false),
  ('f-review', 'Supper club', 'Food', 'Kothrud', 'Pune', (now() AT TIME ZONE 'Asia/Kolkata')::date + 2, '19:00', '21:00', 5, 'f-host', 'Food.', 'Private', 'approval', true);

CREATE FUNCTION pg_temp.expect(label TEXT, actual BIGINT, expected BIGINT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  IF actual IS DISTINCT FROM expected THEN RAISE EXCEPTION '% : expected %, got %', label, expected, actual; END IF;
END $$;
CREATE FUNCTION pg_temp.status_of(p_event TEXT, p_user TEXT) RETURNS TEXT LANGUAGE sql AS $$
  SELECT status FROM public.requests WHERE event_id = p_event AND user_id = p_user
$$;
CREATE FUNCTION pg_temp.notices(p_user TEXT, p_kind TEXT) RETURNS BIGINT LANGUAGE sql AS $$
  SELECT count(*) FROM public.notifications WHERE user_id = p_user AND kind = p_kind
$$;

DO $$
DECLARE
  a public.requests; c public.requests; f public.requests; refused BOOLEAN;
BEGIN
  -- Only gatherings that welcome friends take a party of two.
  refused := false;
  BEGIN PERFORM public.mehfil_reserve('f-solo', 'f-a', 'Hi', 2); EXCEPTION WHEN OTHERS THEN refused := SQLERRM = 'This gathering is one person per request'; END;
  IF NOT refused THEN RAISE EXCEPTION 'a +1 was accepted at a gathering that does not welcome friends'; END IF;
  -- Calls without a party size still work (one person).
  PERFORM public.mehfil_reserve('f-solo', 'f-b', 'Hi');
  PERFORM pg_temp.expect('one-person request by default', (SELECT seats FROM public.requests WHERE event_id = 'f-solo' AND user_id = 'f-b'), 1);

  -- Aanya brings a friend: 2 of 3 places. Kabir alone: 3 of 3, full.
  a := public.mehfil_reserve('f-open', 'f-a', 'Hi', 2);
  PERFORM pg_temp.expect('the party holds two places', public.mehfil_taken('f-open'), 2);
  IF a.friend_token IS NULL THEN RAISE EXCEPTION 'no invite link for the +1'; END IF;
  PERFORM public.mehfil_reserve('f-open', 'f-b', 'Hi', 1);
  PERFORM pg_temp.expect('full', public.mehfil_taken('f-open'), 3);
  -- Zoya with a friend, then Dev alone: both waitlisted.
  c := public.mehfil_reserve('f-open', 'f-c', 'Hi', 2);
  PERFORM public.mehfil_reserve('f-open', 'f-d', 'Hi', 1);
  IF pg_temp.status_of('f-open', 'f-c') <> 'waitlisted' OR pg_temp.status_of('f-open', 'f-d') <> 'waitlisted' THEN RAISE EXCEPTION 'expected both on the waitlist'; END IF;
  PERFORM pg_temp.expect('listing facts count seats', (SELECT taken FROM public.mehfil_listing_facts(ARRAY['f-open'])), 3);

  -- Riya accepts Aanya's invite with her own account: confirmed with no extra place.
  f := public.mehfil_claim_friend(a.friend_token, 'f-friend');
  IF f.status <> 'approved' OR f.seats <> 0 OR f.companion_of <> a.id THEN RAISE EXCEPTION 'friend not confirmed as a companion'; END IF;
  PERFORM pg_temp.expect('claiming takes no extra place', public.mehfil_taken('f-open'), 3);
  PERFORM pg_temp.expect('the invite link is used up', (SELECT count(*) FROM public.requests WHERE id = a.id AND friend_token IS NULL), 1);
  PERFORM pg_temp.expect('Aanya hears Riya accepted', pg_temp.notices('f-a', 'friend_claimed'), 1);
  PERFORM pg_temp.expect('Riya hears she is in', pg_temp.notices('f-friend', 'approved'), 1);
  refused := false;
  BEGIN PERFORM public.mehfil_claim_friend(a.friend_token, 'f-friend2'); EXCEPTION WHEN OTHERS THEN refused := true; END;
  IF NOT refused THEN RAISE EXCEPTION 'an invite link was used twice'; END IF;
  -- The host decides on the guest who asked, never on the friend.
  refused := false;
  BEGIN PERFORM public.mehfil_decide(f.id, 'f-host', 'declined'); EXCEPTION WHEN OTHERS THEN refused := SQLERRM = 'Decide on the guest who invited them'; END;
  IF NOT refused THEN RAISE EXCEPTION 'the host decided on a friend directly'; END IF;

  -- Riya can't make it: one place frees. Zoya's party needs two, so Dev (alone) moves up.
  PERFORM public.mehfil_cancel('f-open', 'f-friend');
  PERFORM pg_temp.expect('Aanya keeps her own place', (SELECT seats FROM public.requests WHERE id = a.id), 1);
  IF pg_temp.status_of('f-open', 'f-a') <> 'approved' THEN RAISE EXCEPTION 'Aanya lost her place when her friend left'; END IF;
  IF pg_temp.status_of('f-open', 'f-d') <> 'approved' THEN RAISE EXCEPTION 'Dev should have moved up'; END IF;
  IF pg_temp.status_of('f-open', 'f-c') <> 'waitlisted' THEN RAISE EXCEPTION 'a party of two was split or squeezed in'; END IF;
  PERFORM pg_temp.expect('full again', public.mehfil_taken('f-open'), 3);
  PERFORM pg_temp.expect('Riya is not told off for her own choice', pg_temp.notices('f-friend', 'companion_cancelled'), 0);

  -- Zoya drops her unaccepted +1: now she fits when a place opens.
  PERFORM public.mehfil_drop_friend('f-open', 'f-c');
  PERFORM pg_temp.expect('Zoya is now one person', (SELECT seats FROM public.requests WHERE event_id = 'f-open' AND user_id = 'f-c'), 1);
  PERFORM public.mehfil_cancel('f-open', 'f-b');
  IF pg_temp.status_of('f-open', 'f-c') <> 'approved' THEN RAISE EXCEPTION 'Zoya should have moved up'; END IF;
END $$;

-- Approval gathering: the party waits together, and the host's one decision covers both.
DO $$
DECLARE a public.requests; f public.requests; refused BOOLEAN;
BEGIN
  a := public.mehfil_reserve('f-review', 'f-a', 'We love food', 2);
  f := public.mehfil_claim_friend(a.friend_token, 'f-friend2');
  IF f.status <> 'pending' THEN RAISE EXCEPTION 'the friend should wait with the guest who invited them'; END IF;
  PERFORM pg_temp.expect('the friend is told they are waiting on the host', pg_temp.notices('f-friend2', 'friend_pending'), 1);
  PERFORM pg_temp.expect('the host is asked about one request, not two',
    (SELECT (data->>'count')::int FROM public.notifications WHERE user_id = 'f-host' AND kind = 'host_new_request' AND event_id = 'f-review'), 1);
  PERFORM public.mehfil_decide(a.id, 'f-host', 'approved');
  IF pg_temp.status_of('f-review', 'f-friend2') <> 'approved' THEN RAISE EXCEPTION 'the friend did not follow the host decision'; END IF;
  PERFORM pg_temp.expect('two places taken', public.mehfil_taken('f-review'), 2);

  -- Aanya cancels: Om's place ends too, and he is told why.
  PERFORM public.mehfil_cancel('f-review', 'f-a');
  IF pg_temp.status_of('f-review', 'f-friend2') <> 'cancelled' THEN RAISE EXCEPTION 'the friend kept a place after the inviter left'; END IF;
  PERFORM pg_temp.expect('Om is told his place ended', pg_temp.notices('f-friend2', 'companion_cancelled'), 1);
  PERFORM pg_temp.expect('nothing taken', public.mehfil_taken('f-review'), 0);
END $$;

-- The host removes only the friend: the guest keeps their place and one frees up.
DO $$
DECLARE a public.requests; f public.requests;
BEGIN
  a := public.mehfil_reserve('f-review', 'f-c', 'Hello', 2);
  PERFORM public.mehfil_decide(a.id, 'f-host', 'approved');
  f := public.mehfil_claim_friend((SELECT friend_token FROM public.requests WHERE id = a.id), 'f-d');
  PERFORM public.mehfil_decide(f.id, 'f-host', 'removed');
  IF pg_temp.status_of('f-review', 'f-c') <> 'approved' THEN RAISE EXCEPTION 'removing the friend removed the guest'; END IF;
  PERFORM pg_temp.expect('one place taken after removing the friend', public.mehfil_taken('f-review'), 1);
END $$;

-- The host cancels the gathering: every guest and friend is told it is cancelled.
DO $$
BEGIN
  PERFORM public.mehfil_cancel_event('f-open', 'f-host');
  PERFORM pg_temp.expect('no confirmed places remain', public.mehfil_taken('f-open'), 0);
  PERFORM pg_temp.expect('Aanya is told the gathering is cancelled', pg_temp.notices('f-a', 'cancelled'), 1);
END $$;

-- Block & age checks inside mehfil_claim_friend (both directions for host and inviter).
INSERT INTO public.users (id, phone, name, email, verified, host_verified, dob) VALUES
  ('f-adult', '9400000010', 'Tara Roy', 't@example.test', true, false, (now() AT TIME ZONE 'Asia/Kolkata')::date - interval '25 years'),
  ('f-minor', '9400000011', 'Nikhil Rao', 'n@example.test', true, false, (now() AT TIME ZONE 'Asia/Kolkata')::date - interval '16 years');
INSERT INTO public.events (id, title, category, area, city, date, time, end_time, capacity, host_id, description, address, join_mode, friends_welcome, adults_only)
VALUES ('f-adults', 'Evening jazz', 'Music', 'Kothrud', 'Pune', (now() AT TIME ZONE 'Asia/Kolkata')::date + 3, '19:00', '21:00', 6, 'f-host', 'Music.', 'Private', 'open', true, true);
DO $$
DECLARE inv public.requests; f public.requests; err TEXT;
BEGIN
  inv := public.mehfil_reserve('f-adults', 'f-a', 'Jazz!', 2);
  -- Host blocked claimant.
  INSERT INTO public.blocks (blocker_id, blocked_id) VALUES ('f-host', 'f-adult');
  BEGIN PERFORM public.mehfil_claim_friend(inv.friend_token, 'f-adult'); err := NULL; EXCEPTION WHEN OTHERS THEN err := SQLERRM; END;
  IF err IS DISTINCT FROM 'This gathering isn''t available to you' THEN RAISE EXCEPTION 'host->claimant block not enforced: %', err; END IF;
  DELETE FROM public.blocks WHERE blocker_id = 'f-host' AND blocked_id = 'f-adult';
  -- Claimant blocked host.
  INSERT INTO public.blocks (blocker_id, blocked_id) VALUES ('f-adult', 'f-host');
  BEGIN PERFORM public.mehfil_claim_friend(inv.friend_token, 'f-adult'); err := NULL; EXCEPTION WHEN OTHERS THEN err := SQLERRM; END;
  IF err IS DISTINCT FROM 'This gathering isn''t available to you' THEN RAISE EXCEPTION 'claimant->host block not enforced: %', err; END IF;
  DELETE FROM public.blocks WHERE blocker_id = 'f-adult' AND blocked_id = 'f-host';
  -- Inviter blocked claimant.
  INSERT INTO public.blocks (blocker_id, blocked_id) VALUES ('f-a', 'f-adult');
  BEGIN PERFORM public.mehfil_claim_friend(inv.friend_token, 'f-adult'); err := NULL; EXCEPTION WHEN OTHERS THEN err := SQLERRM; END;
  IF err IS DISTINCT FROM 'This gathering isn''t available to you' THEN RAISE EXCEPTION 'inviter->claimant block not enforced: %', err; END IF;
  DELETE FROM public.blocks WHERE blocker_id = 'f-a' AND blocked_id = 'f-adult';
  -- Claimant blocked inviter.
  INSERT INTO public.blocks (blocker_id, blocked_id) VALUES ('f-adult', 'f-a');
  BEGIN PERFORM public.mehfil_claim_friend(inv.friend_token, 'f-adult'); err := NULL; EXCEPTION WHEN OTHERS THEN err := SQLERRM; END;
  IF err IS DISTINCT FROM 'This gathering isn''t available to you' THEN RAISE EXCEPTION 'claimant->inviter block not enforced: %', err; END IF;
  DELETE FROM public.blocks WHERE blocker_id = 'f-adult' AND blocked_id = 'f-a';
  -- Missing DOB and underage rejected atomically.
  BEGIN PERFORM public.mehfil_claim_friend(inv.friend_token, 'f-b'); err := NULL; EXCEPTION WHEN OTHERS THEN err := SQLERRM; END;
  IF err IS DISTINCT FROM 'Add your date of birth before accepting' THEN RAISE EXCEPTION 'missing dob not enforced: %', err; END IF;
  BEGIN PERFORM public.mehfil_claim_friend(inv.friend_token, 'f-minor'); err := NULL; EXCEPTION WHEN OTHERS THEN err := SQLERRM; END;
  IF err IS DISTINCT FROM 'Age requirement is not met' THEN RAISE EXCEPTION 'min age not enforced: %', err; END IF;
  -- Unblocked adult succeeds.
  f := public.mehfil_claim_friend(inv.friend_token, 'f-adult');
  IF f.status <> 'approved' OR f.companion_of <> inv.id THEN RAISE EXCEPTION 'eligible adult friend claim failed'; END IF;
END $$;

SELECT 'plus-one smoke: ok' AS result;

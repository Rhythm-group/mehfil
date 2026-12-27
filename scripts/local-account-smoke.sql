-- Editing gatherings and deleting accounts. Run only against a disposable local database, after
-- scripts/local-supabase-bootstrap.sql and every migration.
INSERT INTO public.users (id, phone, name, email, verified, host_verified) VALUES
  ('e-host', '9500000001', 'Mira Kapoor', 'host@example.test', true, true),
  ('e-a', '9500000002', 'Aanya Rao', 'a@example.test', true, false),
  ('e-b', '9500000003', 'Kabir Shah', 'b@example.test', true, false),
  ('e-c', '9500000004', 'Zoya Ali', 'c@example.test', true, false),
  ('e-host2', '9500000005', 'Dev Iyer', 'd@example.test', true, true);
INSERT INTO public.host_verifications (user_id, document_type, provider, id_masked, id_hash, full_name, verified_at)
VALUES ('e-host', 'aadhaar', 'mock', 'XXXX XXXX 1234', 'hash-of-mira', 'Mira Kapoor', now());

INSERT INTO public.events (id, title, category, area, city, date, time, end_time, capacity, host_id, description, address, join_mode, price_inr)
VALUES
  ('e-event', 'Chess evening', 'Games', 'Kothrud', 'Pune', (now() AT TIME ZONE 'Asia/Kolkata')::date + 3, '18:00', '20:00', 3, 'e-host', 'Bring a board.', '12 MG Road', 'open', 200),
  ('e-other', 'Poetry night', 'Creative', 'Baner', 'Pune', (now() AT TIME ZONE 'Asia/Kolkata')::date + 4, '19:00', '21:00', 5, 'e-host2', 'Read.', 'Private', 'open', 0);

CREATE FUNCTION pg_temp.expect(label TEXT, actual BIGINT, expected BIGINT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  IF actual IS DISTINCT FROM expected THEN RAISE EXCEPTION '% : expected %, got %', label, expected, actual; END IF;
END $$;
-- Runs a statement that must be refused with exactly this message.
CREATE FUNCTION pg_temp.refused(label TEXT, run TEXT, message TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE run;
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> message THEN RAISE EXCEPTION '% : refused with "%" instead of "%"', label, SQLERRM, message; END IF;
    RETURN;
  END;
  RAISE EXCEPTION '% : was allowed', label;
END $$;
CREATE FUNCTION pg_temp.status_of(p_event TEXT, p_user TEXT) RETURNS TEXT LANGUAGE sql AS $$
  SELECT status FROM public.requests WHERE event_id = p_event AND user_id = p_user
$$;

-- Two guest places: Aanya and Kabir confirmed, Zoya waitlisted.
SELECT public.mehfil_reserve('e-event', 'e-a', 'Hi'), public.mehfil_reserve('e-event', 'e-b', 'Hi'), public.mehfil_reserve('e-event', 'e-c', 'Hi');

-- Editing: the limits once guests have joined.
SELECT pg_temp.refused('only the host edits', $q$SELECT public.mehfil_edit_event('e-event', 'e-a', '{"title":"Mine now"}')$q$, 'Only the host may edit');
UPDATE public.users SET host_verified = false WHERE id = 'e-host';
SELECT pg_temp.refused('revoked host cannot edit', $q$SELECT public.mehfil_edit_event('e-event', 'e-host', '{"description":"Blocked edit"}')$q$, 'Host verification required');
UPDATE public.users SET host_verified = true WHERE id = 'e-host';
SELECT pg_temp.refused('places stay above those taken', $q$SELECT public.mehfil_edit_event('e-event', 'e-host', '{"capacity":2}')$q$, 'Places can''t go below the guests already confirmed');
SELECT pg_temp.refused('the price cannot rise', $q$SELECT public.mehfil_edit_event('e-event', 'e-host', '{"price_inr":300}')$q$, 'The price can''t go up once guests have joined');
SELECT pg_temp.refused('who can join stays', $q$SELECT public.mehfil_edit_event('e-event', 'e-host', '{"adults_only":true,"min_age":18}')$q$, 'Who can join can''t change once guests have joined');
SELECT pg_temp.refused('questions stay', $q$SELECT public.mehfil_edit_event('e-event', 'e-host', '{"questions":["Why?"]}')$q$, 'Questions can''t change once guests have asked to join');
SELECT pg_temp.refused('no moving into the past', format($q$SELECT public.mehfil_edit_event('e-event', 'e-host', '{"date":"%s"}')$q$, (now() AT TIME ZONE 'Asia/Kolkata')::date - 1), 'Choose an upcoming event time');

DO $$
DECLARE result JSONB;
BEGIN
  -- A text-only change tells nobody; an edit can't hand the gathering to someone else or cancel it.
  result := public.mehfil_edit_event('e-event', 'e-host', '{"description":"Bring a board and a friend.","host_id":"e-a","status":"cancelled"}');
  PERFORM pg_temp.expect('nobody told about a description change', (result->>'told')::int, 0);
  PERFORM pg_temp.expect('owner and status unchanged', (SELECT count(*) FROM public.events WHERE id = 'e-event' AND host_id = 'e-host' AND status = 'published'), 1);
  PERFORM pg_temp.expect('description saved', (SELECT count(*) FROM public.events WHERE id = 'e-event' AND description = 'Bring a board and a friend.'), 1);

  -- Lowering the price is fine.
  PERFORM public.mehfil_edit_event('e-event', 'e-host', '{"price_inr":150}');

  -- New time and place: every guest with a request is told, with what it was before.
  result := public.mehfil_edit_event('e-event', 'e-host', '{"time":"19:00","end_time":"21:00","area":"Baner","address":"4 FC Road"}');
  PERFORM pg_temp.expect('three guests told', (result->>'told')::int, 3);
  PERFORM pg_temp.expect('the notice says what changed',
    (SELECT count(*) FROM public.notifications WHERE user_id = 'e-a' AND kind = 'gathering_changed'
       AND data->'changed' ? 'when' AND data->'changed' ? 'where' AND data->>'previousTime' = '18:00' AND data->>'eventTime' = '19:00'), 1);

  -- One more place: the waitlist moves up.
  PERFORM public.mehfil_edit_event('e-event', 'e-host', '{"capacity":4}');
  IF pg_temp.status_of('e-event', 'e-c') <> 'approved' THEN RAISE EXCEPTION 'more places did not move the waitlist up'; END IF;
END $$;

-- A guest deletes their account: their place is released for others, and the host is told.
INSERT INTO public.reports (event_id, user_id, reason) VALUES ('e-other', 'e-b', 'A concern Kabir raised');
INSERT INTO public.reports (user_id, target_user_id, reason) VALUES ('e-a', 'e-b', 'A concern about Kabir');
DO $$
DECLARE result JSONB;
BEGIN
  PERFORM public.mehfil_reserve('e-other', 'e-b', 'Hi');
  result := public.mehfil_delete_account('e-b');
  PERFORM pg_temp.expect('two places released', (result->>'releasedPlaces')::int, 2);
  PERFORM pg_temp.expect('the account is gone', (SELECT count(*) FROM public.users WHERE id = 'e-b'), 0);
  PERFORM pg_temp.expect('the host heard a guest left', (SELECT count(*) FROM public.notifications WHERE user_id = 'e-host' AND kind = 'host_guest_cancelled'), 1);
  PERFORM pg_temp.expect('a report they made is kept, without their name',
    (SELECT count(*) FROM public.reports WHERE reason = 'A concern Kabir raised' AND user_id IS NULL), 1);
  PERFORM pg_temp.expect('a report about them is kept, with a note',
    (SELECT count(*) FROM public.reports WHERE reason = 'A concern about Kabir' AND target_user_id IS NULL AND subject_note LIKE 'The reported person deleted their account on %'), 1);
END $$;

-- The host deletes their account: their gathering is cancelled, guests are told (the notice
-- survives the gathering), and their identity code is kept for 180 days.
INSERT INTO public.reports (event_id, user_id, reason) VALUES ('e-event', 'e-c', 'A concern about the chess evening');
DO $$
DECLARE result JSONB;
BEGIN
  result := public.mehfil_delete_account('e-host');
  PERFORM pg_temp.expect('one gathering cancelled', (result->>'cancelledGatherings')::int, 1);
  PERFORM pg_temp.expect('the gathering is gone with its host', (SELECT count(*) FROM public.events WHERE id = 'e-event'), 0);
  PERFORM pg_temp.expect('guests keep the cancellation notice',
    (SELECT count(*) FROM public.notifications WHERE user_id IN ('e-a', 'e-c') AND kind = 'cancelled' AND event_id IS NULL AND data->>'eventTitle' = 'Chess evening'), 2);
  PERFORM pg_temp.expect('the identity code is retired', (SELECT count(*) FROM public.retired_identities WHERE id_hash = 'hash-of-mira'), 1);
  PERFORM pg_temp.expect('the report about the gathering is kept, with a note',
    (SELECT count(*) FROM public.reports WHERE reason = 'A concern about the chess evening' AND event_id IS NULL AND subject_note LIKE 'About the gathering "Chess evening"%'), 1);
  PERFORM pg_temp.expect('nothing of theirs is left behind',
    (SELECT count(*) FROM public.host_verifications WHERE user_id = 'e-host') + (SELECT count(*) FROM public.notifications WHERE user_id = 'e-host'), 0);
END $$;

-- A host with a guest already checked in can't delete until the gathering ends.
INSERT INTO public.events (id, title, category, area, city, date, time, end_time, capacity, host_id, description, address, join_mode)
VALUES ('e-soon', 'Starting soon', 'Games', 'Kothrud', 'Pune', (now() AT TIME ZONE 'Asia/Kolkata' + interval '1 day')::date, '10:00', '12:00', 4, 'e-host2', 'Soon.', 'Private', 'open');
INSERT INTO public.requests (event_id, user_id, note, status, token, checked_in) VALUES ('e-soon', 'e-a', 'Hi', 'approved', 'tok-soon', true);
SELECT pg_temp.refused('a gathering under way blocks deletion', $q$SELECT public.mehfil_delete_account('e-host2')$q$,
  'A gathering you host has guests checked in. Delete your account after it ends.');
SELECT pg_temp.expect('nothing was deleted', (SELECT count(*) FROM public.users WHERE id = 'e-host2'), 1);

SELECT 'account smoke: ok' AS result;

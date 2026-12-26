-- Notification queue checks. Run only against a disposable local database after all migrations
-- (scripts/local-supabase-bootstrap.sql first). Fails with an exception on the first wrong result.
INSERT INTO public.users (id, phone, name, email, verified, host_verified) VALUES
  ('n-host', '9250000001', 'Mira Kapoor', 'mira@example.test', true, true),
  ('n-a', '9250000002', 'Aanya Rao', 'a@example.test', true, false),
  ('n-b', '9250000003', 'Kabir Shah', 'b@example.test', true, false),
  ('n-c', '9250000004', 'Zoya Ali', 'c@example.test', true, false),
  ('n-d', '9250000005', 'Dev Iyer', 'd@example.test', true, false);

-- An approval gathering with two guest places, tomorrow evening.
INSERT INTO public.events (id, title, category, area, city, date, time, end_time, capacity, host_id, description, address, join_mode)
VALUES ('n-event', 'Chess evening', 'Games', 'Kothrud', 'Pune',
  (now() AT TIME ZONE 'Asia/Kolkata')::date + 1, '18:00', '20:00', 3, 'n-host', 'Bring a board.', 'Private address', 'approval');

CREATE FUNCTION pg_temp.expect(label TEXT, actual BIGINT, expected BIGINT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  IF actual IS DISTINCT FROM expected THEN RAISE EXCEPTION '% : expected %, got %', label, expected, actual; END IF;
END $$;
CREATE FUNCTION pg_temp.n(p_user TEXT, p_kind TEXT) RETURNS BIGINT LANGUAGE sql AS $$
  SELECT count(*) FROM public.notifications WHERE user_id = p_user AND kind = p_kind
$$;

DO $$
DECLARE
  a public.requests; b public.requests; c public.requests; d public.requests;
BEGIN
  -- Asking to join: the guest gets an email-only confirmation; the host one bundled alert.
  a := public.mehfil_reserve('n-event', 'n-a', 'Hi');
  b := public.mehfil_reserve('n-event', 'n-b', 'Hello');
  d := public.mehfil_reserve('n-event', 'n-d', 'Hey');
  PERFORM pg_temp.expect('guest confirmation queued', pg_temp.n('n-a', 'request_received'), 1);
  PERFORM pg_temp.expect('confirmation is email-only',
    (SELECT count(*) FROM public.notifications WHERE user_id = 'n-a' AND kind = 'request_received' AND NOT in_app), 1);
  PERFORM pg_temp.expect('three requests share one host alert', pg_temp.n('n-host', 'host_new_request'), 1);
  PERFORM pg_temp.expect('host alert counts all three',
    (SELECT (data->>'count')::int FROM public.notifications WHERE user_id = 'n-host' AND kind = 'host_new_request'), 3);
  PERFORM pg_temp.expect('host alert waits to bundle',
    (SELECT count(*) FROM public.notifications WHERE event_id = 'n-event' AND kind = 'host_new_request' AND email_send_after > now() + interval '9 minutes'), 1);

  -- A declined request.
  PERFORM public.mehfil_decide(d.id, 'n-host', 'declined');
  PERFORM pg_temp.expect('guest D declined', pg_temp.n('n-d', 'declined'), 1);

  -- The host approves A and B: each guest hears, and the host hears the gathering is full, once.
  PERFORM public.mehfil_decide(a.id, 'n-host', 'approved');
  PERFORM public.mehfil_decide(b.id, 'n-host', 'approved');
  PERFORM pg_temp.expect('guest A approved', pg_temp.n('n-a', 'approved'), 1);
  PERFORM pg_temp.expect('guest B approved', pg_temp.n('n-b', 'approved'), 1);
  PERFORM pg_temp.expect('host told it is full', pg_temp.n('n-host', 'host_full'), 1);
  PERFORM pg_temp.expect('event facts travel with the notice',
    (SELECT count(*) FROM public.notifications WHERE user_id = 'n-a' AND kind = 'approved' AND data->>'eventTitle' = 'Chess evening' AND data->>'eventTime' = '18:00'), 1);

  -- A third guest asks while the gathering is full: straight onto the waitlist, no host alert.
  c := public.mehfil_reserve('n-event', 'n-c', 'Me too');
  PERFORM pg_temp.expect('guest C waitlisted', pg_temp.n('n-c', 'waitlisted'), 1);
  PERFORM pg_temp.expect('no request alert for a waitlisted guest',
    (SELECT (data->>'count')::int FROM public.notifications WHERE user_id = 'n-host' AND kind = 'host_new_request'), 3);

  -- Guest A cancels: the host hears (by first name), and C is promoted for review.
  PERFORM public.mehfil_cancel('n-event', 'n-a');
  PERFORM pg_temp.expect('guest A gets nothing for their own cancellation', pg_temp.n('n-a', 'cancelled'), 0);
  PERFORM pg_temp.expect('host told a guest cancelled',
    (SELECT count(*) FROM public.notifications WHERE user_id = 'n-host' AND kind = 'host_guest_cancelled' AND data->>'guestName' = 'Aanya'), 1);
  PERFORM pg_temp.expect('guest C told a place opened', pg_temp.n('n-c', 'waitlist_review'), 1);

  -- C is approved: full again, but the host's "full" notice is not repeated.
  PERFORM public.mehfil_decide(c.id, 'n-host', 'approved');
  PERFORM pg_temp.expect('guest C approved', pg_temp.n('n-c', 'approved'), 1);
  PERFORM pg_temp.expect('"full" sent once per gathering', pg_temp.n('n-host', 'host_full'), 1);

END $$;

-- Reminders, at fixed times. Requests are dated days back so they count as joined long enough ago, whatever the clock says.
UPDATE public.requests SET updated_at = now() - interval '3 days' WHERE event_id = 'n-event';
DO $$
DECLARE
  v_tomorrow DATE := (now() AT TIME ZONE 'Asia/Kolkata')::date + 1;
  ist TEXT := ' Asia/Kolkata';
BEGIN
  -- 18:00 the day before: too early.
  PERFORM public.mehfil_queue_reminders(((v_tomorrow - 1)::text || ' 18:00' || ist)::timestamptz);
  PERFORM pg_temp.expect('no evening reminder before 19:00', (SELECT count(*) FROM public.notifications WHERE event_id = 'n-event' AND kind = 'reminder_eve'), 0);
  -- 19:05 the day before: confirmed guests (B and C) and the host's summary; running twice adds nothing.
  PERFORM public.mehfil_queue_reminders(((v_tomorrow - 1)::text || ' 19:05' || ist)::timestamptz);
  PERFORM public.mehfil_queue_reminders(((v_tomorrow - 1)::text || ' 19:10' || ist)::timestamptz);
  PERFORM pg_temp.expect('evening reminders for confirmed guests only', (SELECT count(*) FROM public.notifications WHERE event_id = 'n-event' AND kind = 'reminder_eve'), 2);
  PERFORM pg_temp.expect('host summary once', pg_temp.n('n-host', 'host_summary'), 1);
  PERFORM pg_temp.expect('summary counts confirmed guests',
    (SELECT (data->>'confirmed')::int FROM public.notifications WHERE event_id = 'n-event' AND kind = 'host_summary'), 2);
  -- 08:55 on the day, before an 18:00 start: too early (do not wake evening guests).
  PERFORM public.mehfil_queue_reminders((v_tomorrow::text || ' 08:55' || ist)::timestamptz);
  PERFORM pg_temp.expect('no morning reminder before 09:00 for an evening gathering', (SELECT count(*) FROM public.notifications WHERE event_id = 'n-event' AND kind = 'reminder_day'), 0);
  -- 09:30 on the day, before an 18:00 start: morning reminders.
  PERFORM public.mehfil_queue_reminders((v_tomorrow::text || ' 09:30' || ist)::timestamptz);
  PERFORM pg_temp.expect('morning reminders', (SELECT count(*) FROM public.notifications WHERE event_id = 'n-event' AND kind = 'reminder_day'), 2);
  -- The day after, nobody checked in: no feedback requests.
  PERFORM public.mehfil_queue_reminders(((v_tomorrow + 1)::text || ' 10:30' || ist)::timestamptz);
  PERFORM pg_temp.expect('no feedback without check-ins', (SELECT count(*) FROM public.notifications WHERE event_id = 'n-event' AND kind IN ('feedback', 'host_feedback')), 0);
  -- One guest checked in: they and the host are asked for feedback.
  UPDATE public.requests SET checked_in = true WHERE event_id = 'n-event' AND user_id = 'n-b';
  PERFORM public.mehfil_queue_reminders(((v_tomorrow + 1)::text || ' 10:30' || ist)::timestamptz);
  PERFORM pg_temp.expect('feedback for the checked-in guest', pg_temp.n('n-b', 'feedback'), 1);
  PERFORM pg_temp.expect('no feedback for the guest who did not come', pg_temp.n('n-c', 'feedback'), 0);
  PERFORM pg_temp.expect('host asked for feedback', pg_temp.n('n-host', 'host_feedback'), 1);
END $$;

-- (A gathering with checked-in guests can't be cancelled, so undo the check-in from the feedback test.)
UPDATE public.requests SET checked_in = false WHERE event_id = 'n-event';
-- The host cancels: every remaining guest hears; the host gets no "guest cancelled" alerts for it.
DO $$
DECLARE before_host BIGINT := pg_temp.n('n-host', 'host_guest_cancelled');
BEGIN
  PERFORM public.mehfil_cancel_event('n-event', 'n-host');
  PERFORM pg_temp.expect('guest B told it is cancelled', pg_temp.n('n-b', 'cancelled'), 1);
  PERFORM pg_temp.expect('guest C told it is cancelled', pg_temp.n('n-c', 'cancelled'), 1);
  PERFORM pg_temp.expect('declined guest not told', pg_temp.n('n-d', 'cancelled'), 0);
  PERFORM pg_temp.expect('no guest-cancelled alerts from a host cancellation', pg_temp.n('n-host', 'host_guest_cancelled'), before_host);
END $$;

-- Claiming: due emails are claimed once; the bundled host alert is not due yet.
DO $$
DECLARE claimed BIGINT; again BIGINT;
BEGIN
  SELECT count(*) INTO claimed FROM public.mehfil_claim_emails(500);
  SELECT count(*) INTO again FROM public.mehfil_claim_emails(500);
  PERFORM pg_temp.expect('nothing is claimed twice', again, 0);
  PERFORM pg_temp.expect('the bundled host alert waits',
    (SELECT count(*) FROM public.notifications WHERE event_id = 'n-event' AND kind = 'host_new_request' AND email_status = 'pending'), 1);
  PERFORM pg_temp.expect('everything else due was claimed', claimed,
    (SELECT count(*) FROM public.notifications WHERE email_status = 'sending'));
  -- A sender that died: its claims are released after ten minutes.
  UPDATE public.notifications SET email_claimed_at = now() - interval '11 minutes' WHERE email_status = 'sending';
  SELECT count(*) INTO again FROM public.mehfil_claim_emails(500);
  PERFORM pg_temp.expect('stale claims are released and claimed again', again, claimed);
END $$;

-- host_summary counts confirmed seats (including unclaimed +1s) and excludes companion rows from pending requests.
INSERT INTO public.events (id, title, category, area, city, date, time, end_time, capacity, host_id, description, address, join_mode, friends_welcome)
VALUES
  ('n-plus-open', 'Sunrise chai', 'Food', 'Kothrud', 'Pune', (now() AT TIME ZONE 'Asia/Kolkata')::date + 6, '10:00', '12:00', 6, 'n-host', 'Chai.', 'Private', 'open', true),
  ('n-plus-approval', 'Supper club', 'Food', 'Baner', 'Pune', (now() AT TIME ZONE 'Asia/Kolkata')::date + 6, '19:00', '21:00', 6, 'n-host', 'Food.', 'Private', 'approval', true);

DO $$
DECLARE
  v_day DATE := (now() AT TIME ZONE 'Asia/Kolkata')::date + 6;
  ist TEXT := ' Asia/Kolkata';
  p public.requests;
BEGIN
  PERFORM public.mehfil_reserve('n-plus-open', 'n-a', 'Coming with a friend', 2);
  PERFORM public.mehfil_reserve('n-plus-open', 'n-b', 'Coming solo', 1);
  p := public.mehfil_reserve('n-plus-approval', 'n-c', 'Two of us', 2);
  PERFORM public.mehfil_claim_friend(p.friend_token, 'n-d');
  PERFORM public.mehfil_queue_reminders(((v_day - 1)::text || ' 19:05' || ist)::timestamptz);
  PERFORM pg_temp.expect('summary counts unclaimed +1 seats',
    (SELECT (data->>'confirmed')::int FROM public.notifications WHERE event_id = 'n-plus-open' AND kind = 'host_summary'), 3);
  PERFORM pg_temp.expect('summary pending is zero on open gathering',
    (SELECT (data->>'pending')::int FROM public.notifications WHERE event_id = 'n-plus-open' AND kind = 'host_summary'), 0);
  PERFORM pg_temp.expect('summary pending excludes claimed +1 companion',
    (SELECT (data->>'pending')::int FROM public.notifications WHERE event_id = 'n-plus-approval' AND kind = 'host_summary'), 1);
  PERFORM pg_temp.expect('summary confirmed is zero while pending',
    (SELECT (data->>'confirmed')::int FROM public.notifications WHERE event_id = 'n-plus-approval' AND kind = 'host_summary'), 0);
END $$;

-- Early-morning reminder_day windows (<= 11:00 IST open 2 hours before start).
INSERT INTO public.events (id, title, category, area, city, date, time, end_time, capacity, host_id, description, address, join_mode)
VALUES
  ('n-early', 'Sunrise run', 'Outdoors', 'Kothrud', 'Pune', (now() AT TIME ZONE 'Asia/Kolkata')::date + 10, '07:00', '08:00', 5, 'n-host', 'Run.', 'Private', 'open'),
  ('n-nine', 'Morning walk', 'Outdoors', 'Kothrud', 'Pune', (now() AT TIME ZONE 'Asia/Kolkata')::date + 10, '09:00', '10:00', 5, 'n-host', 'Walk.', 'Private', 'open'),
  ('n-eight', 'Coffee meetup', 'Food', 'Kothrud', 'Pune', (now() AT TIME ZONE 'Asia/Kolkata')::date + 11, '08:00', '09:00', 5, 'n-host', 'Coffee.', 'Private', 'open');
SELECT public.mehfil_reserve('n-early', 'n-a', 'In'),
       public.mehfil_reserve('n-nine', 'n-a', 'In'),
       public.mehfil_reserve('n-eight', 'n-a', 'In');
UPDATE public.requests SET updated_at = now() - interval '3 days' WHERE event_id IN ('n-early', 'n-nine', 'n-eight');
DO $$
DECLARE
  v_early DATE := (now() AT TIME ZONE 'Asia/Kolkata')::date + 10;
  v_eight DATE := (now() AT TIME ZONE 'Asia/Kolkata')::date + 11;
  ist TEXT := ' Asia/Kolkata';
BEGIN
  PERFORM public.mehfil_queue_reminders((v_early::text || ' 04:55' || ist)::timestamptz);
  PERFORM pg_temp.expect('no 07:00 reminder at 04:55', (SELECT count(*) FROM public.notifications WHERE event_id = 'n-early' AND kind = 'reminder_day'), 0);
  PERFORM public.mehfil_queue_reminders((v_early::text || ' 05:05' || ist)::timestamptz);
  PERFORM pg_temp.expect('07:00 reminder queued at 05:05', (SELECT count(*) FROM public.notifications WHERE event_id = 'n-early' AND kind = 'reminder_day'), 1);
  PERFORM pg_temp.expect('no 09:00 reminder at 05:05', (SELECT count(*) FROM public.notifications WHERE event_id = 'n-nine' AND kind = 'reminder_day'), 0);
  PERFORM public.mehfil_queue_reminders((v_early::text || ' 06:55' || ist)::timestamptz);
  PERFORM pg_temp.expect('no 09:00 reminder at 06:55', (SELECT count(*) FROM public.notifications WHERE event_id = 'n-nine' AND kind = 'reminder_day'), 0);
  PERFORM public.mehfil_queue_reminders((v_early::text || ' 07:05' || ist)::timestamptz);
  PERFORM pg_temp.expect('09:00 reminder queued at 07:05', (SELECT count(*) FROM public.notifications WHERE event_id = 'n-nine' AND kind = 'reminder_day'), 1);
  PERFORM public.mehfil_queue_reminders((v_eight::text || ' 08:00' || ist)::timestamptz);
  PERFORM pg_temp.expect('no reminder once gathering has started', (SELECT count(*) FROM public.notifications WHERE event_id = 'n-eight' AND kind = 'reminder_day'), 0);
END $$;

-- mehfil_feed_cities omits gatherings that have already started today.
INSERT INTO public.events (id, title, category, area, city, date, time, end_time, capacity, host_id, description, address, join_mode)
VALUES
  ('n-city-past', 'Earlier today', 'Games', 'Center', 'SmokePast', (now() AT TIME ZONE 'Asia/Kolkata')::date, '00:00', '01:00', 5, 'n-host', 'Past.', 'Private', 'open'),
  ('n-city-next', 'Tomorrow night', 'Games', 'Center', 'SmokeUpcoming', (now() AT TIME ZONE 'Asia/Kolkata')::date + 1, '18:00', '20:00', 5, 'n-host', 'Next.', 'Private', 'open');
DO $$
BEGIN
  IF (now() AT TIME ZONE 'Asia/Kolkata')::time > TIME '00:00' THEN
    PERFORM pg_temp.expect('already-started city excluded',
      (SELECT count(*) FROM public.mehfil_feed_cities() WHERE city = 'SmokePast'), 0);
  END IF;
  PERFORM pg_temp.expect('upcoming city included',
    (SELECT gatherings FROM public.mehfil_feed_cities() WHERE city = 'SmokeUpcoming'), 1);
END $$;

SELECT 'notifications smoke: ok' AS result;

-- Room message retention: deleted 3 days after the gathering unless a pending report needs them.
-- Run only against a disposable local database, after scripts/local-supabase-bootstrap.sql and every migration.
INSERT INTO public.users (id, phone, name, email, verified, host_verified) VALUES
  ('r-host', '9600000001', 'Mira Kapoor', 'host@example.test', true, true),
  ('r-a', '9600000002', 'Aanya Rao', 'a@example.test', true, false),
  ('r-b', '9600000003', 'Kabir Shah', 'b@example.test', true, false),
  ('r-out', '9600000004', 'Someone Else', 'o@example.test', true, false);

-- Dates relative to a fixed "today" (2027-03-10 IST) passed to the purge.
INSERT INTO public.events (id, title, category, area, city, date, time, end_time, capacity, host_id, description, address, status) VALUES
  ('r-due', 'Four days ago', 'Games', 'Kothrud', 'Pune', '2027-03-06', '18:00', '20:00', 6, 'r-host', 'x', 'x', 'published'),
  ('r-edge', 'Exactly three days ago', 'Games', 'Kothrud', 'Pune', '2027-03-07', '18:00', '20:00', 6, 'r-host', 'x', 'x', 'published'),
  ('r-recent', 'Two days ago', 'Games', 'Kothrud', 'Pune', '2027-03-08', '18:00', '20:00', 6, 'r-host', 'x', 'x', 'published'),
  ('r-reported', 'Reported gathering', 'Games', 'Kothrud', 'Pune', '2027-03-01', '18:00', '20:00', 6, 'r-host', 'x', 'x', 'published'),
  ('r-person', 'A member reported another', 'Games', 'Kothrud', 'Pune', '2027-03-01', '18:00', '20:00', 6, 'r-host', 'x', 'x', 'published'),
  ('r-outsider', 'Report about an outsider', 'Games', 'Kothrud', 'Pune', '2027-03-01', '18:00', '20:00', 6, 'r-host', 'x', 'x', 'published'),
  ('r-cancelled', 'Cancelled', 'Games', 'Kothrud', 'Pune', '2027-03-02', '18:00', '20:00', 6, 'r-host', 'x', 'x', 'cancelled');

INSERT INTO public.requests (event_id, user_id, note, status, token) VALUES
  ('r-person', 'r-a', 'Hi', 'approved', 't1'), ('r-person', 'r-b', 'Hi', 'approved', 't2'),
  ('r-outsider', 'r-a', 'Hi', 'approved', 't3');

INSERT INTO public.messages (event_id, user_id, text)
SELECT e.id, 'r-host', 'Hello from ' || e.id FROM public.events e WHERE e.id LIKE 'r-%';
-- A message the host removed is still evidence until the purge.
INSERT INTO public.messages (event_id, user_id, text, deleted_at, deleted_by) VALUES ('r-reported', 'r-a', 'Something unkind', now(), 'r-host');

INSERT INTO public.reports (event_id, user_id, reason, status) VALUES ('r-reported', 'r-b', 'Harassment in the room', 'pending');
INSERT INTO public.reports (user_id, target_user_id, reason, status) VALUES ('r-a', 'r-b', 'Kabir was rude to me', 'pending');
INSERT INTO public.reports (user_id, target_user_id, reason, status) VALUES ('r-out', 'r-a', 'A different matter', 'pending');

CREATE FUNCTION pg_temp.expect(label TEXT, actual BIGINT, expected BIGINT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  IF actual IS DISTINCT FROM expected THEN RAISE EXCEPTION '% : expected %, got %', label, expected, actual; END IF;
END $$;
CREATE FUNCTION pg_temp.left_in(p_event TEXT) RETURNS BIGINT LANGUAGE sql AS $$ SELECT count(*) FROM public.messages WHERE event_id = p_event $$;

DO $$
DECLARE now_ist TIMESTAMPTZ := '2027-03-10 21:00 Asia/Kolkata';
BEGIN
  PERFORM public.mehfil_purge_room_messages(now_ist);
  PERFORM pg_temp.expect('four days after: deleted', pg_temp.left_in('r-due'), 0);
  PERFORM pg_temp.expect('three days after: deleted', pg_temp.left_in('r-edge'), 0);
  PERFORM pg_temp.expect('two days after: kept', pg_temp.left_in('r-recent'), 1);
  PERFORM pg_temp.expect('a pending report about the gathering keeps it, removed messages included', pg_temp.left_in('r-reported'), 2);
  PERFORM pg_temp.expect('a pending report between two members keeps it', pg_temp.left_in('r-person'), 1);
  PERFORM pg_temp.expect('a report involving someone outside the room does not', pg_temp.left_in('r-outsider'), 0);
  PERFORM pg_temp.expect('a cancelled gathering follows the same rule', pg_temp.left_in('r-cancelled'), 0);
  PERFORM pg_temp.expect('deleted rooms are marked', (SELECT count(*) FROM public.events WHERE id LIKE 'r-%' AND messages_deleted_at IS NOT NULL), 4);
  PERFORM pg_temp.expect('kept rooms are not', (SELECT count(*) FROM public.events WHERE id IN ('r-recent', 'r-reported', 'r-person') AND messages_deleted_at IS NOT NULL), 0);

  -- Resolving the report lets the next run delete that room.
  UPDATE public.reports SET status = 'resolved' WHERE event_id = 'r-reported';
  PERFORM public.mehfil_purge_room_messages(now_ist);
  PERFORM pg_temp.expect('deleted once the report is resolved', pg_temp.left_in('r-reported'), 0);
  PERFORM pg_temp.expect('still kept while the other report is pending', pg_temp.left_in('r-person'), 1);
END $$;

-- A deleted room takes no new messages (they would vanish at the next run).
DO $$
DECLARE refused TEXT;
BEGIN
  BEGIN
    PERFORM public.mehfil_send_message('r-due', 'r-host', 'Anyone still here?');
  EXCEPTION WHEN OTHERS THEN refused := SQLERRM;
  END;
  IF refused IS DISTINCT FROM 'This room''s messages have been deleted' THEN RAISE EXCEPTION 'sending to a deleted room: %', coalesce(refused, 'was allowed'); END IF;
  -- An open room still works.
  PERFORM public.mehfil_send_message('r-recent', 'r-host', 'Thanks for coming!');
  PERFORM pg_temp.expect('an open room takes messages', pg_temp.left_in('r-recent'), 2);
END $$;

SELECT 'room retention smoke: ok' AS result;

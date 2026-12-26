-- UPI payment checks: what's owed, deadlines, reminders, released places, the guest's reference,
-- the host's confirmations and refunds.
-- Run only against a disposable local database, after scripts/local-supabase-bootstrap.sql and every migration.
INSERT INTO public.users (id, phone, name, email, verified, host_verified) VALUES
  ('pay-host', '9710000001', 'Mira Kapoor', 'host@example.test', true, true),
  ('pay-host2', '9710000002', 'Arjun Mehta', 'host2@example.test', true, true),
  ('pay-a', '9710000003', 'Aanya Rao', 'a@example.test', true, false),
  ('pay-b', '9710000004', 'Kabir Shah', 'b@example.test', true, false),
  ('pay-c', '9710000005', 'Zoya Ali', 'c@example.test', true, false),
  ('pay-d', '9710000006', 'Dev Iyer', 'd@example.test', true, false),
  ('pay-friend', '9710000007', 'Riya Sen', 'r@example.test', true, false);
INSERT INTO public.host_payment_details (user_id, upi_id) VALUES ('pay-host', 'mira.kapoor@okhdfc');

-- p-paid: open, ₹400, 2 guest places, in 5 days. p-review: approval, ₹300, in 5 days.
-- p-soon: open, ₹200, starts in 3 hours. p-free: open, free. p-nupi: priced, host has no UPI ID.
INSERT INTO public.events (id, title, category, area, city, date, time, end_time, capacity, host_id, description, address, join_mode, friends_welcome, price_inr)
VALUES
  ('pay-paid', 'Pottery', 'Creative', 'Kothrud', 'Pune', (now() AT TIME ZONE 'Asia/Kolkata')::date + 5, '18:00', '20:00', 3, 'pay-host', 'Clay.', 'Private', 'open', true, 400),
  ('pay-review', 'Supper club', 'Food', 'Kothrud', 'Pune', (now() AT TIME ZONE 'Asia/Kolkata')::date + 5, '19:00', '21:00', 6, 'pay-host', 'Food.', 'Private', 'approval', true, 300),
  ('pay-soon', 'Evening walk', 'Outdoors', 'Kothrud', 'Pune', ((now() + interval '3 hours') AT TIME ZONE 'Asia/Kolkata')::date, to_char((now() + interval '3 hours') AT TIME ZONE 'Asia/Kolkata', 'HH24:MI'), '23:59', 6, 'pay-host', 'Walk.', 'Private', 'open', false, 200),
  ('pay-free', 'Book swap', 'Books', 'Kothrud', 'Pune', (now() AT TIME ZONE 'Asia/Kolkata')::date + 5, '18:00', '20:00', 6, 'pay-host', 'Books.', 'Private', 'open', false, NULL),
  ('pay-nupi', 'Tea tasting', 'Food', 'Kothrud', 'Pune', (now() AT TIME ZONE 'Asia/Kolkata')::date + 5, '18:00', '20:00', 6, 'pay-host2', 'Tea.', 'Private', 'open', false, 250);

CREATE FUNCTION pg_temp.expect(label TEXT, actual TEXT, expected TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  IF actual IS DISTINCT FROM expected THEN RAISE EXCEPTION '% : expected %, got %', label, expected, actual; END IF;
END $$;
CREATE FUNCTION pg_temp.req(p_event TEXT, p_user TEXT) RETURNS public.requests LANGUAGE sql AS $$
  SELECT * FROM public.requests WHERE event_id = p_event AND user_id = p_user
$$;
CREATE FUNCTION pg_temp.notices(p_user TEXT, p_kind TEXT) RETURNS TEXT LANGUAGE sql AS $$
  SELECT count(*)::text FROM public.notifications WHERE user_id = p_user AND kind = p_kind
$$;
CREATE FUNCTION pg_temp.refused(p_sql TEXT, p_message TEXT) RETURNS BOOLEAN LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql; RETURN false;
EXCEPTION WHEN OTHERS THEN
  IF SQLERRM <> p_message THEN RAISE EXCEPTION 'expected "%", got "%"', p_message, SQLERRM; END IF;
  RETURN true;
END $$;

DO $$
DECLARE r public.requests; start TIMESTAMPTZ;
BEGIN
  -- Free gatherings and a host without a UPI ID.
  PERFORM public.mehfil_reserve('pay-free', 'pay-a', 'Hi');
  PERFORM pg_temp.expect('free: no payment', (pg_temp.req('pay-free', 'pay-a')).payment_status, NULL);
  PERFORM public.mehfil_reserve('pay-nupi', 'pay-a', 'Hi');
  PERFORM pg_temp.expect('no UPI ID: pay at the venue', (pg_temp.req('pay-nupi', 'pay-a')).payment_status, 'pay-at-venue');

  -- Joining an open priced gathering with a friend: due for both seats, deadline 24 hours away.
  PERFORM public.mehfil_reserve('pay-paid', 'pay-a', 'Hi', 2);
  r := pg_temp.req('pay-paid', 'pay-a');
  PERFORM pg_temp.expect('open join is due', r.payment_status, 'due');
  PERFORM pg_temp.expect('amount covers both seats', r.payment_amount::text, '800');
  PERFORM pg_temp.expect('deadline is 24 hours', (abs(extract(epoch FROM r.payment_due_at - (now() + interval '24 hours'))) < 5)::text, 'true');
  PERFORM pg_temp.expect('"you''re in" says what is owed', (SELECT (data->>'amount') FROM public.notifications WHERE user_id = 'pay-a' AND event_id = 'pay-paid' AND kind = 'approved'), '800');

  -- The friend accepts: no payment of their own; the guest still owes for two.
  PERFORM public.mehfil_claim_friend(r.friend_token, 'pay-friend');
  PERFORM pg_temp.expect('friend carries no payment', (pg_temp.req('pay-paid', 'pay-friend')).payment_status, NULL);
  PERFORM pg_temp.expect('guest still owes for two', (pg_temp.req('pay-paid', 'pay-a')).payment_amount::text, '800');

  -- References must be 12 digits, from someone with a confirmed place.
  PERFORM pg_temp.expect('short reference refused', pg_temp.refused($q$SELECT public.mehfil_mark_paid('pay-paid', 'pay-a', '12345')$q$, 'Enter the 12-digit UPI reference')::text, 'true');
  PERFORM pg_temp.expect('friend cannot mark paid', pg_temp.refused($q$SELECT public.mehfil_mark_paid('pay-paid', 'pay-friend', '123456789012')$q$, 'No payment is due for this place')::text, 'true');
  PERFORM pg_temp.expect('free place cannot mark paid', pg_temp.refused($q$SELECT public.mehfil_mark_paid('pay-free', 'pay-a', '123456789012')$q$, 'No payment is due for this place')::text, 'true');

  -- The guest pays; correcting the reference doesn't tell the host twice... it does tell them of the change.
  r := public.mehfil_mark_paid('pay-paid', 'pay-a', '123456789012');
  PERFORM pg_temp.expect('marked as sent', r.payment_status, 'sent');
  PERFORM pg_temp.expect('host told', pg_temp.notices('pay-host', 'host_payment_sent'), '1');
  r := public.mehfil_mark_paid('pay-paid', 'pay-a', '123456789012');
  PERFORM pg_temp.expect('same reference again is quiet', pg_temp.notices('pay-host', 'host_payment_sent'), '1');

  -- Only the host settles; "not received" gives a fresh deadline and clears the reference.
  PERFORM pg_temp.expect('guest cannot confirm', pg_temp.refused(format($q$SELECT public.mehfil_settle_payment(%L, 'pay-a', 'received')$q$, r.id), 'Only the host may confirm payments')::text, 'true');
  r := public.mehfil_settle_payment(r.id, 'pay-host', 'not_received');
  PERFORM pg_temp.expect('back to due', r.payment_status, 'due');
  PERFORM pg_temp.expect('reference cleared', r.payment_ref, NULL);
  PERFORM pg_temp.expect('fresh 12+ hours', (r.payment_due_at >= now() + interval '12 hours' - interval '5 seconds')::text, 'true');
  PERFORM pg_temp.expect('guest told it did not arrive', pg_temp.notices('pay-a', 'payment_not_received'), '1');
  r := public.mehfil_mark_paid('pay-paid', 'pay-a', '999988887777');
  r := public.mehfil_settle_payment(r.id, 'pay-host', 'received');
  PERFORM pg_temp.expect('received', r.payment_status, 'received');
  PERFORM pg_temp.expect('guest told it arrived', pg_temp.notices('pay-a', 'payment_received'), '1');
  PERFORM pg_temp.expect('refunding needs a refund due', pg_temp.refused(format($q$SELECT public.mehfil_settle_payment(%L, 'pay-host', 'refunded')$q$, r.id), 'Invalid payment update')::text, 'true');

  -- Leaving 5 days ahead after paying: refund due, host reminded, guest told.
  PERFORM public.mehfil_cancel('pay-paid', 'pay-a');
  r := pg_temp.req('pay-paid', 'pay-a');
  PERFORM pg_temp.expect('refund due on leaving early', r.payment_status, 'refund_due');
  PERFORM pg_temp.expect('host asked to refund', pg_temp.notices('pay-host', 'host_refund_due'), '1');
  PERFORM pg_temp.expect('guest told a refund is coming', pg_temp.notices('pay-a', 'refund_due'), '1');
  PERFORM pg_temp.expect('friend left with them', (pg_temp.req('pay-paid', 'pay-friend')).status, 'cancelled');

  -- Asking again before the refund: the host still has the money, so it counts as paid.
  PERFORM public.mehfil_reserve('pay-paid', 'pay-a', 'Back again');
  r := pg_temp.req('pay-paid', 'pay-a');
  PERFORM pg_temp.expect('rejoining keeps the payment', r.payment_status, 'received');
  PERFORM public.mehfil_cancel('pay-paid', 'pay-a');
  r := public.mehfil_settle_payment((pg_temp.req('pay-paid', 'pay-a')).id, 'pay-host', 'refunded');
  PERFORM pg_temp.expect('refunded', r.payment_status, 'refunded');
  PERFORM pg_temp.expect('guest told of refund', pg_temp.notices('pay-a', 'refunded'), '1');

  -- Approval gatherings: nothing owed while pending; due once the host says yes.
  PERFORM public.mehfil_reserve('pay-review', 'pay-b', 'Hi');
  PERFORM pg_temp.expect('pending owes nothing yet', (pg_temp.req('pay-review', 'pay-b')).payment_status, NULL);
  PERFORM public.mehfil_decide((pg_temp.req('pay-review', 'pay-b')).id, 'pay-host', 'approved');
  PERFORM pg_temp.expect('due on approval', (pg_temp.req('pay-review', 'pay-b')).payment_status, 'due');
  -- Removed by the host after paying: refund due.
  PERFORM public.mehfil_mark_paid('pay-review', 'pay-b', '111122223333');
  PERFORM public.mehfil_decide((pg_temp.req('pay-review', 'pay-b')).id, 'pay-host', 'removed');
  PERFORM pg_temp.expect('removed after paying: refund due', (pg_temp.req('pay-review', 'pay-b')).payment_status, 'refund_due');

  -- Close to the gathering: a 2-hour deadline, never after an hour before it starts.
  PERFORM public.mehfil_reserve('pay-soon', 'pay-c', 'Hi');
  r := pg_temp.req('pay-soon', 'pay-c');
  SELECT public.mehfil_event_start(e) INTO start FROM public.events e WHERE id = 'pay-soon';
  PERFORM pg_temp.expect('short deadline before start', (r.payment_due_at <= start - interval '1 hour' AND r.payment_due_at > now())::text, 'true');
  -- Leaving within 24 hours after paying: no refund.
  PERFORM public.mehfil_mark_paid('pay-soon', 'pay-c', '444455556666');
  PERFORM public.mehfil_cancel('pay-soon', 'pay-c');
  PERFORM pg_temp.expect('late leave keeps payment', (pg_temp.req('pay-soon', 'pay-c')).payment_status, 'sent');

  -- Reminder 6 hours before the deadline (only after 2 hours), once.
  PERFORM public.mehfil_reserve('pay-paid', 'pay-b', 'Hi');
  UPDATE public.requests SET payment_requested_at = now() - interval '19 hours', payment_due_at = now() + interval '5 hours'
    WHERE event_id = 'pay-paid' AND user_id = 'pay-b';
  PERFORM public.mehfil_payment_deadlines();
  PERFORM public.mehfil_payment_deadlines();
  PERFORM pg_temp.expect('one reminder', pg_temp.notices('pay-b', 'payment_reminder'), '1');

  -- A waitlisted guest and an unpaid place past its deadline: released, waitlist moves up.
  PERFORM public.mehfil_reserve('pay-paid', 'pay-c', 'Hi');
  PERFORM public.mehfil_reserve('pay-paid', 'pay-d', 'Hi');
  PERFORM pg_temp.expect('third guest waitlisted', (pg_temp.req('pay-paid', 'pay-d')).status, 'waitlisted');
  UPDATE public.requests SET payment_due_at = now() - interval '1 minute' WHERE event_id = 'pay-paid' AND user_id = 'pay-b';
  PERFORM public.mehfil_payment_deadlines();
  r := pg_temp.req('pay-paid', 'pay-b');
  PERFORM pg_temp.expect('unpaid place released', r.status, 'cancelled');
  PERFORM pg_temp.expect('marked expired', r.payment_status, 'expired');
  PERFORM pg_temp.expect('guest told', pg_temp.notices('pay-b', 'payment_expired'), '1');
  PERFORM pg_temp.expect('host told', pg_temp.notices('pay-host', 'host_payment_expired'), '1');
  PERFORM pg_temp.expect('host not told it was a cancellation', (SELECT count(*)::text FROM public.notifications WHERE user_id = 'pay-host' AND event_id = 'pay-paid' AND kind = 'host_guest_cancelled' AND data->>'guestName' = 'Kabir'), '0');
  PERFORM pg_temp.expect('waitlist moved up', (pg_temp.req('pay-paid', 'pay-d')).status, 'approved');
  PERFORM pg_temp.expect('promoted guest now owes', (pg_temp.req('pay-paid', 'pay-d')).payment_status, 'due');
  -- A paid (sent) place is never released, even past the deadline.
  PERFORM public.mehfil_mark_paid('pay-paid', 'pay-c', '777766665555');
  UPDATE public.requests SET payment_due_at = now() - interval '1 minute' WHERE event_id = 'pay-paid' AND user_id = 'pay-c';
  PERFORM public.mehfil_payment_deadlines();
  PERFORM pg_temp.expect('sent place kept', (pg_temp.req('pay-paid', 'pay-c')).status, 'approved');

  -- Paying right at the deadline. Kabir's place was released a minute ago and both places are
  -- taken again, so his late reference means the host owes him a refund.
  r := public.mehfil_mark_paid('pay-paid', 'pay-b', '121212121212');
  PERFORM pg_temp.expect('late, place gone: refund due', r.payment_status, 'refund_due');
  PERFORM pg_temp.expect('late, place gone: still released', r.status, 'cancelled');
  PERFORM pg_temp.expect('late, place gone: guest told', pg_temp.notices('pay-b', 'late_payment_refund'), '1');
  PERFORM pg_temp.expect('late, place gone: host asked to refund', (SELECT count(*)::text FROM public.notifications WHERE user_id = 'pay-host' AND event_id = 'pay-paid' AND kind = 'host_refund_due' AND data->>'guestName' = 'Kabir'), '1');
  -- Dev's place is released too, and nobody is waiting: his late reference gets it back.
  UPDATE public.requests SET payment_due_at = now() - interval '5 minutes' WHERE event_id = 'pay-paid' AND user_id = 'pay-d';
  PERFORM public.mehfil_payment_deadlines();
  PERFORM pg_temp.expect('Dev released', (pg_temp.req('pay-paid', 'pay-d')).payment_status, 'expired');
  r := public.mehfil_mark_paid('pay-paid', 'pay-d', '343434343434');
  PERFORM pg_temp.expect('late, place free: back in', r.status, 'approved');
  PERFORM pg_temp.expect('late, place free: marked sent', r.payment_status, 'sent');
  PERFORM pg_temp.expect('late, place free: new pass', (r.ticket_code IS NOT NULL)::text, 'true');
  PERFORM pg_temp.expect('late, place free: guest told', pg_temp.notices('pay-d', 'late_payment_kept'), '1');
  PERFORM pg_temp.expect('still no overbooking', public.mehfil_taken('pay-paid')::text, '2');
  -- More than 30 minutes after the deadline is too late.
  PERFORM public.mehfil_settle_payment(r.id, 'pay-host', 'not_received');
  UPDATE public.requests SET payment_due_at = now() - interval '31 minutes' WHERE id = r.id;
  PERFORM public.mehfil_payment_deadlines();
  PERFORM pg_temp.expect('too late refused', pg_temp.refused($q$SELECT public.mehfil_mark_paid('pay-paid', 'pay-d', '565656565656')$q$, 'No payment is due for this place')::text, 'true');
  -- An unpaid guest for the cancellation check below.
  PERFORM public.mehfil_reserve('pay-paid', 'pay-a', 'One more time');
  PERFORM pg_temp.expect('Aanya owes again', (pg_temp.req('pay-paid', 'pay-a')).payment_status, 'due');

  -- The host cancels the gathering: paid guests are owed refunds, unpaid ones owe nothing.
  PERFORM public.mehfil_cancel_event('pay-paid', 'pay-host');
  PERFORM pg_temp.expect('cancelled gathering: refund due', (pg_temp.req('pay-paid', 'pay-c')).payment_status, 'refund_due');
  PERFORM pg_temp.expect('cancelled gathering: unpaid is void', (pg_temp.req('pay-paid', 'pay-a')).payment_status, 'void');

  -- The table and functions stay out of reach of signed-in users.
  PERFORM pg_temp.expect('UPI table closed to users', has_table_privilege('authenticated', 'public.host_payment_details', 'SELECT')::text, 'false');
  -- The app's server role reads and saves UPI IDs (the tests themselves run as a superuser).
  PERFORM pg_temp.expect('UPI table open to the server', has_table_privilege('service_role', 'public.host_payment_details', 'SELECT,INSERT,UPDATE')::text, 'true');
  PERFORM pg_temp.expect('mark paid closed to users', has_function_privilege('authenticated', 'public.mehfil_mark_paid(text,text,text)', 'EXECUTE')::text, 'false');
  PERFORM pg_temp.expect('settle closed to users', has_function_privilege('authenticated', 'public.mehfil_settle_payment(text,text,text)', 'EXECUTE')::text, 'false');
  PERFORM pg_temp.expect('bad UPI ID refused', pg_temp.refused($q$INSERT INTO public.host_payment_details VALUES ('pay-host2', 'not a upi id')$q$, 'new row for relation "host_payment_details" violates check constraint "host_payment_details_upi_id_check"')::text, 'true');
  RAISE NOTICE 'payments smoke: all checks passed';
END $$;

-- Review fixes (migration 19): one booking per UPI reference; price cuts follow through.
INSERT INTO public.events (id, title, category, area, city, date, time, end_time, capacity, host_id, description, address, join_mode, friends_welcome, price_inr)
VALUES ('pay-cut', 'Pottery II', 'Creative', 'Kothrud', 'Pune', (now() AT TIME ZONE 'Asia/Kolkata')::date + 5, '18:00', '20:00', 6, 'pay-host', 'Clay.', 'Private', 'open', true, 500);
DO $$
DECLARE r public.requests;
BEGIN
  PERFORM public.mehfil_reserve('pay-cut', 'pay-a', 'Hi');
  PERFORM public.mehfil_reserve('pay-cut', 'pay-b', 'Hi', 2);
  PERFORM public.mehfil_reserve('pay-cut', 'pay-c', 'Hi');
  -- A reference already used for another booking is refused; the same guest can resend their own.
  PERFORM public.mehfil_mark_paid('pay-cut', 'pay-a', '555500001111');
  PERFORM pg_temp.expect('reference reuse refused', pg_temp.refused($q$SELECT public.mehfil_mark_paid('pay-cut', 'pay-c', '555500001111')$q$, 'This UPI reference has already been used')::text, 'true');
  PERFORM pg_temp.expect('own reference again is fine', (public.mehfil_mark_paid('pay-cut', 'pay-a', '555500001111')).payment_status, 'sent');
  PERFORM pg_temp.expect('the index backs it up', pg_temp.refused($q$UPDATE public.requests SET payment_ref = '555500001111' WHERE event_id = 'pay-cut' AND user_id = 'pay-c'$q$, 'duplicate key value violates unique constraint "uniq_requests_payment_ref"')::text, 'true');

  -- Lowering the price: unpaid places are re-priced (both seats for a +1); the host hears about the guest who paid ₹500.
  UPDATE public.events SET price_inr = 400 WHERE id = 'pay-cut';
  PERFORM pg_temp.expect('unpaid +1 re-priced', (pg_temp.req('pay-cut', 'pay-b')).payment_amount::text, '800');
  PERFORM pg_temp.expect('unpaid single re-priced', (pg_temp.req('pay-cut', 'pay-c')).payment_amount::text, '400');
  PERFORM pg_temp.expect('paid amount kept', (pg_temp.req('pay-cut', 'pay-a')).payment_amount::text, '500');
  PERFORM pg_temp.expect('host told the difference', (SELECT (data->>'amount') || ' from ' || (data->>'count') FROM public.notifications WHERE user_id = 'pay-host' AND event_id = 'pay-cut' AND kind = 'host_price_lowered'), '100 from 1');
  -- Making it free cancels what's still owed.
  UPDATE public.events SET price_inr = NULL WHERE id = 'pay-cut';
  PERFORM pg_temp.expect('free: nothing owed', (pg_temp.req('pay-cut', 'pay-c')).payment_status, 'void');
  RAISE NOTICE 'payment review fixes: all checks passed';
END $$;

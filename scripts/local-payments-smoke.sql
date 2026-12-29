-- Razorpay payment checks (migration 21): what's owed per payment mode, verified payments from the
-- webhook, refunds owed and their results, deadlines, late payments and price cuts.
-- Run only against a disposable local database, after scripts/local-supabase-bootstrap.sql and every migration.
INSERT INTO public.users (id, phone, name, email, verified, host_verified) VALUES
  ('pay-host', '9710000001', 'Mira Kapoor', 'host@example.test', true, true),
  ('pay-host2', '9710000002', 'Arjun Mehta', 'host2@example.test', true, true),
  ('pay-a', '9710000003', 'Aanya Rao', 'a@example.test', true, false),
  ('pay-b', '9710000004', 'Kabir Shah', 'b@example.test', true, false),
  ('pay-c', '9710000005', 'Zoya Ali', 'c@example.test', true, false),
  ('pay-d', '9710000006', 'Dev Iyer', 'd@example.test', true, false),
  ('pay-friend', '9710000007', 'Riya Sen', 'r@example.test', true, false);
-- Only Mira has connected Razorpay (tokens are opaque here; the app encrypts real ones).
INSERT INTO public.host_gateway_accounts (user_id, account_id, access_token_enc, refresh_token_enc, mode, expires_at, refresh_expires_at)
VALUES ('pay-host', 'acc_mira', 'enc-a', 'enc-r', 'test', now() + interval '60 days', now() + interval '150 days');

INSERT INTO public.events (id, title, category, area, city, date, time, end_time, capacity, host_id, description, address, join_mode, friends_welcome, price_inr, payment_mode)
VALUES
  ('pay-paid', 'Pottery', 'Creative', 'Kothrud', 'Pune', (now() AT TIME ZONE 'Asia/Kolkata')::date + 5, '18:00', '20:00', 3, 'pay-host', 'Clay.', 'Private', 'open', true, 400, 'online'),
  ('pay-dep', 'Supper club', 'Food', 'Kothrud', 'Pune', (now() AT TIME ZONE 'Asia/Kolkata')::date + 5, '19:00', '21:00', 6, 'pay-host', 'Food.', 'Private', 'approval', true, 300, 'deposit'),
  ('pay-venue', 'Tea tasting', 'Food', 'Kothrud', 'Pune', (now() AT TIME ZONE 'Asia/Kolkata')::date + 5, '18:00', '20:00', 6, 'pay-host', 'Tea.', 'Private', 'open', false, 250, 'venue'),
  ('pay-nogw', 'Book club', 'Books', 'Kothrud', 'Pune', (now() AT TIME ZONE 'Asia/Kolkata')::date + 5, '18:00', '20:00', 6, 'pay-host2', 'Books.', 'Private', 'open', false, 150, 'online'),
  ('pay-free', 'Book swap', 'Books', 'Kothrud', 'Pune', (now() AT TIME ZONE 'Asia/Kolkata')::date + 5, '18:00', '20:00', 6, 'pay-host', 'Books.', 'Private', 'open', false, NULL, NULL),
  ('pay-cut', 'Pottery II', 'Creative', 'Kothrud', 'Pune', (now() AT TIME ZONE 'Asia/Kolkata')::date + 5, '18:00', '20:00', 6, 'pay-host', 'Clay.', 'Private', 'open', true, 500, 'deposit');

CREATE FUNCTION pg_temp.expect(label TEXT, actual TEXT, expected TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  IF actual IS DISTINCT FROM expected THEN RAISE EXCEPTION '% : expected %, got %', label, expected, actual; END IF;
END $$;
CREATE FUNCTION pg_temp.req(p_event TEXT, p_user TEXT) RETURNS public.requests LANGUAGE sql AS $$
  SELECT * FROM public.requests WHERE event_id = p_event AND user_id = p_user
$$;
CREATE FUNCTION pg_temp.notices(p_user TEXT, p_kind TEXT, p_event TEXT DEFAULT NULL) RETURNS TEXT LANGUAGE sql AS $$
  SELECT count(*)::text FROM public.notifications WHERE user_id = p_user AND kind = p_kind AND (p_event IS NULL OR event_id = p_event)
$$;
-- Stands in for the app creating a payment link on the host's Razorpay account.
CREATE FUNCTION pg_temp.link(p_event TEXT, p_user TEXT, p_link TEXT) RETURNS INTEGER LANGUAGE plpgsql AS $$
DECLARE v_charge INTEGER;
BEGIN
  UPDATE public.requests SET payment_link_id = p_link, gateway_account_id = 'acc_mira',
    payment_charge_paise = ceil(payment_online * 100 * 1.0236)::int, payment_fee_paise = ceil(payment_online * 100 * 0.0236)::int
    WHERE event_id = p_event AND user_id = p_user RETURNING payment_charge_paise INTO v_charge;
  RETURN v_charge;
END $$;

DO $$
DECLARE r public.requests; charge INTEGER;
BEGIN
  -- What's owed depends on the mode and on the host having connected Razorpay.
  PERFORM public.mehfil_reserve('pay-free', 'pay-a', 'Hi');
  PERFORM pg_temp.expect('free: nothing owed', (pg_temp.req('pay-free', 'pay-a')).payment_status, NULL);
  PERFORM public.mehfil_reserve('pay-venue', 'pay-a', 'Hi');
  PERFORM pg_temp.expect('venue mode', (pg_temp.req('pay-venue', 'pay-a')).payment_status, 'pay-at-venue');
  PERFORM public.mehfil_reserve('pay-nogw', 'pay-a', 'Hi');
  PERFORM pg_temp.expect('online, but host not connected: at the venue', (pg_temp.req('pay-nogw', 'pay-a')).payment_status, 'pay-at-venue');

  -- Online, with a friend: both seats online, 24 hours to pay; "you're in" says how much.
  PERFORM public.mehfil_reserve('pay-paid', 'pay-a', 'Hi', 2);
  r := pg_temp.req('pay-paid', 'pay-a');
  PERFORM pg_temp.expect('online due', r.payment_status, 'due');
  PERFORM pg_temp.expect('online covers both seats', r.payment_online::text, '800');
  PERFORM pg_temp.expect('24 hours to pay', (abs(extract(epoch FROM r.payment_due_at - (now() + interval '24 hours'))) < 5)::text, 'true');
  PERFORM pg_temp.expect('notice has the online amount', (SELECT data->>'amount' FROM public.notifications WHERE user_id = 'pay-a' AND event_id = 'pay-paid' AND kind = 'approved'), '800');
  PERFORM public.mehfil_claim_friend(r.friend_token, 'pay-friend');
  PERFORM pg_temp.expect('friend pays nothing', (pg_temp.req('pay-paid', 'pay-friend')).payment_status, NULL);

  -- Deposit: nothing while the host reviews; half online once approved, the rest at the venue.
  PERFORM public.mehfil_reserve('pay-dep', 'pay-b', 'Hi');
  PERFORM pg_temp.expect('pending owes nothing', (pg_temp.req('pay-dep', 'pay-b')).payment_status, NULL);
  PERFORM public.mehfil_decide((pg_temp.req('pay-dep', 'pay-b')).id, 'pay-host', 'approved');
  r := pg_temp.req('pay-dep', 'pay-b');
  PERFORM pg_temp.expect('deposit is half', r.payment_online::text, '150');
  PERFORM pg_temp.expect('deposit notice', (SELECT (data->>'deposit') || '/' || (data->>'restAtVenue') FROM public.notifications WHERE user_id = 'pay-b' AND event_id = 'pay-dep' AND kind = 'approved'), 'true/150');

  -- The webhook: only the right account, the full amount, once.
  charge := pg_temp.link('pay-paid', 'pay-a', 'plink_a1');
  PERFORM pg_temp.expect('other account ignored', public.mehfil_gateway_paid('plink_a1', 'pay_x', charge, 'acc_someone_else'), 'ignored');
  PERFORM pg_temp.expect('underpaid ignored', public.mehfil_gateway_paid('plink_a1', 'pay_x', charge - 1, 'acc_mira'), 'ignored');
  PERFORM pg_temp.expect('unknown link ignored', public.mehfil_gateway_paid('plink_nope', 'pay_x', charge, 'acc_mira'), 'ignored');
  PERFORM pg_temp.expect('paid', public.mehfil_gateway_paid('plink_a1', 'pay_a1', charge, 'acc_mira'), 'paid');
  r := pg_temp.req('pay-paid', 'pay-a');
  PERFORM pg_temp.expect('verified as received', r.payment_status || '/' || r.gateway_payment_id, 'received/pay_a1');
  PERFORM pg_temp.expect('guest told', pg_temp.notices('pay-a', 'payment_received', 'pay-paid'), '1');
  PERFORM pg_temp.expect('host told', pg_temp.notices('pay-host', 'host_payment_received', 'pay-paid'), '1');
  PERFORM pg_temp.expect('same delivery again', public.mehfil_gateway_paid('plink_a1', 'pay_a1', charge, 'acc_mira'), 'duplicate');
  PERFORM pg_temp.expect('a second payment is refunded', public.mehfil_gateway_paid('plink_a1', 'pay_a2', charge, 'acc_mira'), 'extra');
  PERFORM pg_temp.expect('one payment id per place', (SELECT count(*)::text FROM public.requests WHERE gateway_payment_id = 'pay_a1'), '1');

  -- The guest leaves 5 days ahead: the ticket amount comes back automatically (not the fee); no host chore.
  PERFORM public.mehfil_cancel('pay-paid', 'pay-a');
  r := pg_temp.req('pay-paid', 'pay-a');
  PERFORM pg_temp.expect('refund owed', r.payment_status, 'refund_due');
  PERFORM pg_temp.expect('guest-caused refund excludes the fee', r.refund_amount_paise::text, '80000');
  PERFORM pg_temp.expect('guest told', pg_temp.notices('pay-a', 'refund_due', 'pay-paid'), '1');
  PERFORM pg_temp.expect('host not asked to refund by hand', pg_temp.notices('pay-host', 'host_refund_due', 'pay-paid'), '0');
  PERFORM pg_temp.expect('payment work exists', public.mehfil_payment_work_exists()::text, 'true');
  -- The app sends it; Razorpay confirms.
  UPDATE public.requests SET gateway_refund_id = 'rfnd_a1', payment_status = 'refund_pending', refund_requested_at = now() WHERE id = r.id;
  PERFORM public.mehfil_gateway_refund_result('rfnd_a1', true);
  PERFORM pg_temp.expect('refunded', (pg_temp.req('pay-paid', 'pay-a')).payment_status, 'refunded');
  PERFORM pg_temp.expect('guest told of refund', pg_temp.notices('pay-a', 'refunded', 'pay-paid'), '1');
  PERFORM public.mehfil_gateway_refund_result('rfnd_a1', false, 'late');
  PERFORM pg_temp.expect('a late failure doesn''t undo a refund', (pg_temp.req('pay-paid', 'pay-a')).payment_status, 'refunded');

  -- The host removes a guest who paid the deposit: everything back, fee included.
  charge := pg_temp.link('pay-dep', 'pay-b', 'plink_b1');
  PERFORM public.mehfil_gateway_paid('plink_b1', 'pay_b1', charge, 'acc_mira');
  PERFORM public.mehfil_decide((pg_temp.req('pay-dep', 'pay-b')).id, 'pay-host', 'removed');
  r := pg_temp.req('pay-dep', 'pay-b');
  PERFORM pg_temp.expect('host-caused refund is everything', r.refund_amount_paise::text, charge::text);
  -- A refund Razorpay couldn't make: the host is told.
  UPDATE public.requests SET gateway_refund_id = 'rfnd_b1', payment_status = 'refund_pending' WHERE id = r.id;
  PERFORM public.mehfil_gateway_refund_result('rfnd_b1', false, 'insufficient balance');
  PERFORM pg_temp.expect('refund failed', (pg_temp.req('pay-dep', 'pay-b')).payment_status, 'refund_failed');
  PERFORM pg_temp.expect('host told it failed', pg_temp.notices('pay-host', 'host_refund_failed', 'pay-dep'), '1');

  -- Deadlines: the unpaid place is released and the waitlist moves up.
  PERFORM public.mehfil_reserve('pay-paid', 'pay-b', 'Hi');
  PERFORM public.mehfil_reserve('pay-paid', 'pay-c', 'Hi');
  PERFORM public.mehfil_reserve('pay-paid', 'pay-d', 'Hi');
  PERFORM pg_temp.expect('third guest waitlisted', (pg_temp.req('pay-paid', 'pay-d')).status, 'waitlisted');
  charge := pg_temp.link('pay-paid', 'pay-b', 'plink_k1');
  UPDATE public.requests SET payment_due_at = now() - interval '1 minute' WHERE event_id = 'pay-paid' AND user_id = 'pay-b';
  PERFORM public.mehfil_payment_deadlines();
  PERFORM pg_temp.expect('unpaid released', (pg_temp.req('pay-paid', 'pay-b')).payment_status, 'expired');
  PERFORM pg_temp.expect('waitlist moved up', (pg_temp.req('pay-paid', 'pay-d')).payment_status, 'due');
  -- Kabir pays anyway, but the place has gone: the whole payment goes back.
  PERFORM pg_temp.expect('late, place gone', public.mehfil_gateway_paid('plink_k1', 'pay_k1', charge, 'acc_mira'), 'refund');
  r := pg_temp.req('pay-paid', 'pay-b');
  PERFORM pg_temp.expect('late payment refunded in full', r.payment_status || '/' || r.refund_amount_paise, 'refund_due/' || charge);
  -- Dev doesn't pay either; nobody's waiting this time, so his late payment gets the place back.
  charge := pg_temp.link('pay-paid', 'pay-d', 'plink_d1');
  UPDATE public.requests SET payment_due_at = now() - interval '1 minute' WHERE event_id = 'pay-paid' AND user_id = 'pay-d';
  PERFORM public.mehfil_payment_deadlines();
  PERFORM pg_temp.expect('Dev released', (pg_temp.req('pay-paid', 'pay-d')).payment_status, 'expired');
  PERFORM pg_temp.expect('late, place free', public.mehfil_gateway_paid('plink_d1', 'pay_d1', charge, 'acc_mira'), 'restored');
  r := pg_temp.req('pay-paid', 'pay-d');
  PERFORM pg_temp.expect('back in, paid', r.status || '/' || r.payment_status, 'approved/received');
  PERFORM pg_temp.expect('with a new pass', (r.ticket_code IS NOT NULL)::text, 'true');
  PERFORM pg_temp.expect('guest told', pg_temp.notices('pay-d', 'late_payment_kept', 'pay-paid'), '1');
  PERFORM pg_temp.expect('never overbooked', (public.mehfil_taken('pay-paid') <= 2)::text, 'true');

  -- The host cancels: paid places are refunded in full, unpaid ones owe nothing.
  PERFORM public.mehfil_cancel_event('pay-paid', 'pay-host');
  PERFORM pg_temp.expect('cancelled: refund in full', (pg_temp.req('pay-paid', 'pay-d')).refund_amount_paise::text, (pg_temp.req('pay-paid', 'pay-d')).payment_charge_paise::text);
  PERFORM pg_temp.expect('cancelled: unpaid is void', (pg_temp.req('pay-paid', 'pay-c')).payment_status, 'void');

  -- Price cuts: unpaid deposits re-priced; guests who paid hear nothing new, the host does.
  PERFORM public.mehfil_reserve('pay-cut', 'pay-a', 'Hi', 2);
  PERFORM public.mehfil_reserve('pay-cut', 'pay-c', 'Hi');
  charge := pg_temp.link('pay-cut', 'pay-c', 'plink_c9');
  PERFORM public.mehfil_gateway_paid('plink_c9', 'pay_c9', charge, 'acc_mira');
  UPDATE public.events SET price_inr = 400 WHERE id = 'pay-cut';
  PERFORM pg_temp.expect('unpaid +1 deposit re-priced', (pg_temp.req('pay-cut', 'pay-a')).payment_online::text, '400');
  -- The reminder asks for the online half, not the full price.
  UPDATE public.requests SET payment_due_at = now() + interval '3 hours', payment_requested_at = now() - interval '21 hours'
    WHERE event_id = 'pay-cut' AND user_id = 'pay-a';
  PERFORM public.mehfil_payment_deadlines();
  PERFORM pg_temp.expect('deposit reminder', (SELECT (data->>'amount') || '/' || (data->>'deposit') || '/' || (data->>'restAtVenue')
    FROM public.notifications WHERE user_id = 'pay-a' AND event_id = 'pay-cut' AND kind = 'payment_reminder'), '400/true/400');
  PERFORM pg_temp.expect('host told the difference', (SELECT data->>'amount' FROM public.notifications WHERE user_id = 'pay-host' AND event_id = 'pay-cut' AND kind = 'host_price_lowered'), '100');

  -- Everything stays out of reach of signed-in users.
  PERFORM pg_temp.expect('accounts closed to users', has_table_privilege('authenticated', 'public.host_gateway_accounts', 'SELECT')::text, 'false');
  PERFORM pg_temp.expect('accounts open to the server', has_table_privilege('service_role', 'public.host_gateway_accounts', 'SELECT,INSERT,UPDATE')::text, 'true');
  PERFORM pg_temp.expect('events log open to the server', has_table_privilege('service_role', 'public.gateway_events', 'INSERT')::text, 'true');
  PERFORM pg_temp.expect('paid closed to users', has_function_privilege('authenticated', 'public.mehfil_gateway_paid(text,text,integer,text)', 'EXECUTE')::text, 'false');
  PERFORM pg_temp.expect('UPI reference function gone', (to_regprocedure('public.mehfil_mark_paid(text,text,text)') IS NULL)::text, 'true');
  RAISE NOTICE 'payments smoke: all checks passed';
END $$;

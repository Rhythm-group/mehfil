-- Fixture for scripts/local-payments-race.pgbench: one priced online gathering with 3 guest places,
-- 40 guests joining, leaving, getting payment links, paying (Razorpay webhooks, some arriving late
-- or twice) and running out of time at once, while the host marks cash payments.
-- Run only against a disposable local database, after scripts/local-supabase-bootstrap.sql and every migration.
INSERT INTO public.users (id, phone, name, email, verified, host_verified)
VALUES ('pay-race-host', '9810000000', 'Race Host', 'race-host@example.test', true, true);
INSERT INTO public.host_gateway_accounts (user_id, account_id, access_token_enc, refresh_token_enc, mode, expires_at, refresh_expires_at)
VALUES ('pay-race-host', 'acc_race', 'enc', 'enc', 'test', now() + interval '60 days', now() + interval '150 days');
INSERT INTO public.users (id, phone, name, email, verified)
SELECT 'pay-race-' || n, '981' || lpad(n::text, 7, '0'), 'Race guest ' || n, 'pay-race-' || n || '@example.test', true
FROM generate_series(1, 40) AS n;
INSERT INTO public.events (id, title, category, area, city, date, time, end_time, capacity, host_id, description, address, join_mode, price_inr, friends_welcome, payment_mode)
VALUES ('pay-race', 'Paid seat race', 'Games', 'Dighi', 'Pune', (now() AT TIME ZONE 'Asia/Kolkata')::date + 3, '18:00', '20:00',
  4, 'pay-race-host', 'Concurrent payment test', 'Private', 'open', 100, true, 'online');

-- The race steps. Expected refusals are fine; anything else, deadlocks included, is raised so
-- pgbench counts it as a failure. Each step is one transaction, as in the app.
CREATE OR REPLACE FUNCTION public.pay_race_step(p_step INT, p_uid INT) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE v_user TEXT := 'pay-race-' || p_uid; v_link TEXT; v_charge INT;
BEGIN
  IF p_step = 1 THEN PERFORM public.mehfil_reserve('pay-race', v_user, 'Hi', CASE WHEN p_uid % 5 = 0 THEN 2 ELSE 1 END);
  ELSIF p_step = 2 THEN PERFORM public.mehfil_cancel('pay-race', v_user);
  ELSIF p_step = 3 THEN
    -- A Razorpay webhook for this guest's link (sometimes a repeat delivery or a second payment).
    SELECT payment_link_id, payment_charge_paise INTO v_link, v_charge FROM public.requests WHERE event_id = 'pay-race' AND user_id = v_user;
    IF v_link IS NOT NULL THEN
      PERFORM public.mehfil_gateway_paid(v_link, 'pay_' || p_uid || '_' || (p_uid * 7 + extract(minute FROM now())::int) % 3, v_charge, 'acc_race');
    END IF;
  ELSIF p_step = 4 THEN
    PERFORM public.mehfil_settle_payment(r.id, 'pay-race-host', CASE r.payment_status WHEN 'refund_due' THEN 'refunded' ELSE 'received' END)
    FROM public.requests r WHERE r.event_id = 'pay-race' AND r.user_id = v_user AND r.gateway_payment_id IS NULL;
  ELSIF p_step = 5 THEN
    UPDATE public.requests SET payment_due_at = now() - interval '1 minute'
      WHERE event_id = 'pay-race' AND user_id = v_user AND status = 'approved' AND payment_status = 'due';
    PERFORM public.mehfil_payment_deadlines();
  ELSE
    -- The app creating a payment link (its own transaction, touching only the request).
    UPDATE public.requests SET payment_link_id = 'plink_' || replace(id, '-', ''), gateway_account_id = 'acc_race',
      payment_charge_paise = payment_online * 100
      WHERE event_id = 'pay-race' AND user_id = v_user AND status = 'approved' AND payment_status = 'due' AND payment_link_id IS NULL;
  END IF;
EXCEPTION
  WHEN deadlock_detected THEN RAISE;
  WHEN raise_exception THEN NULL;
END $$;

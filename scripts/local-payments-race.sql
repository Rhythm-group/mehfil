-- Fixture for scripts/local-payments-race.pgbench: one priced open gathering with 3 guest places,
-- 40 guests joining, leaving, paying and running out of time at once, while the host confirms
-- payments and sends refunds.
-- Run only against a disposable local database, after scripts/local-supabase-bootstrap.sql and every migration.
INSERT INTO public.users (id, phone, name, email, verified, host_verified)
VALUES ('pay-race-host', '9810000000', 'Race Host', 'race-host@example.test', true, true);
INSERT INTO public.host_payment_details (user_id, upi_id) VALUES ('pay-race-host', 'racehost@okhdfc');
INSERT INTO public.users (id, phone, name, email, verified)
SELECT 'pay-race-' || n, '981' || lpad(n::text, 7, '0'), 'Race guest ' || n, 'pay-race-' || n || '@example.test', true
FROM generate_series(1, 40) AS n;
INSERT INTO public.events (id, title, category, area, city, date, time, end_time, capacity, host_id, description, address, join_mode, price_inr, friends_welcome)
VALUES ('pay-race', 'Paid seat race', 'Games', 'Dighi', 'Pune', (now() AT TIME ZONE 'Asia/Kolkata')::date + 3, '18:00', '20:00',
  4, 'pay-race-host', 'Concurrent payment test', 'Private', 'open', 100, true);

-- The race steps. Expected refusals (no place, nothing due) are fine; anything else, deadlocks
-- included, is raised so pgbench counts it as a failure.
CREATE OR REPLACE FUNCTION public.pay_race_step(p_step INT, p_uid INT) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE v_user TEXT := 'pay-race-' || p_uid;
BEGIN
  IF p_step = 1 THEN PERFORM public.mehfil_reserve('pay-race', v_user, 'Hi', CASE WHEN p_uid % 5 = 0 THEN 2 ELSE 1 END);
  ELSIF p_step = 2 THEN PERFORM public.mehfil_cancel('pay-race', v_user);
  ELSIF p_step = 3 THEN PERFORM public.mehfil_mark_paid('pay-race', v_user, lpad((p_uid * 7919)::text, 12, '0'));
  ELSIF p_step = 4 THEN
    -- The host confirms a payment or sends a refund.
    PERFORM public.mehfil_settle_payment(r.id, 'pay-race-host',
      CASE r.payment_status WHEN 'refund_due' THEN 'refunded' WHEN 'sent' THEN (CASE WHEN p_uid % 3 = 0 THEN 'not_received' ELSE 'received' END) ELSE 'received' END)
    FROM public.requests r WHERE r.event_id = 'pay-race' AND r.user_id = v_user;
  ELSE
    UPDATE public.requests SET payment_due_at = now() - interval '1 minute'
      WHERE event_id = 'pay-race' AND user_id = v_user AND status = 'approved' AND payment_status = 'due';
    PERFORM public.mehfil_payment_deadlines();
  END IF;
EXCEPTION
  WHEN deadlock_detected THEN RAISE;
  WHEN raise_exception THEN NULL;
END $$;

-- Rate limits: mehfil_take_action. Run only against a disposable local database, after
-- scripts/local-supabase-bootstrap.sql and every migration.
INSERT INTO public.users (id, phone, name, email, verified) VALUES
  ('l-a', '9700000001', 'Aanya Rao', 'a@example.test', true),
  ('l-b', '9700000002', 'Kabir Shah', 'b@example.test', true);

DO $$
DECLARE allowed INTEGER := 0;
BEGIN
  FOR i IN 1..12 LOOP
    IF public.mehfil_take_action('l-a', 'report', 10, 86400) THEN allowed := allowed + 1; END IF;
  END LOOP;
  IF allowed <> 10 THEN RAISE EXCEPTION 'expected 10 reports allowed, got %', allowed; END IF;
  IF (SELECT count(*) FROM public.action_log WHERE user_id = 'l-a' AND action = 'report') <> 10 THEN
    RAISE EXCEPTION 'refused actions must not be recorded';
  END IF;
  -- Limits are per action and per person.
  IF NOT public.mehfil_take_action('l-a', 'follow', 60, 3600) THEN RAISE EXCEPTION 'another action was limited'; END IF;
  IF NOT public.mehfil_take_action('l-b', 'report', 10, 86400) THEN RAISE EXCEPTION 'another person was limited'; END IF;
  -- Once the window has passed, the action is allowed again.
  UPDATE public.action_log SET created_at = now() - interval '25 hours' WHERE user_id = 'l-a' AND action = 'report';
  IF NOT public.mehfil_take_action('l-a', 'report', 10, 86400) THEN RAISE EXCEPTION 'the window did not reset'; END IF;
END $$;

SELECT 'limits smoke: ok' AS result;

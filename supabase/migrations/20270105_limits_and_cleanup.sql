-- Rate limits for actions that could be repeated to cause harm or cost (reports, follows, blocks,
-- uploads, data downloads), and a daily wake-up for tidying unused cover photos. Safe to run more than once.

-- 1. Recent actions, kept for two days.
CREATE TABLE IF NOT EXISTS public.action_log (
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_action_log_recent ON public.action_log(user_id, action, created_at DESC);
ALTER TABLE public.action_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.action_log FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.action_log TO service_role;

-- Records the action and returns true if the person is under the limit; false (nothing recorded)
-- if they have already done it p_max times in the last p_window_seconds. Serialised per person and
-- action, so parallel requests can't slip past the limit.
CREATE OR REPLACE FUNCTION public.mehfil_take_action(p_user_id TEXT, p_action TEXT, p_max INTEGER, p_window_seconds INTEGER)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('action:' || p_user_id || ':' || p_action));
  IF (SELECT count(*) FROM (
        SELECT 1 FROM public.action_log
        WHERE user_id = p_user_id AND action = p_action AND created_at > now() - make_interval(secs => p_window_seconds)
        LIMIT p_max) recent) >= p_max THEN
    RETURN false;
  END IF;
  INSERT INTO public.action_log (user_id, action) VALUES (p_user_id, p_action);
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.mehfil_take_action(TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mehfil_take_action(TEXT, TEXT, INTEGER, INTEGER) TO service_role;

-- 2. The five-minute schedule also forgets old actions.
CREATE OR REPLACE FUNCTION public.mehfil_run_scheduled()
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  PERFORM public.mehfil_queue_reminders();
  PERFORM public.mehfil_purge_room_messages();
  DELETE FROM public.notifications
    WHERE created_at < now() - interval '120 days' AND email_status IN ('sent', 'skipped', 'failed');
  DELETE FROM public.retired_identities WHERE retired_at < now() - interval '180 days';
  DELETE FROM public.action_log WHERE created_at < now() - interval '2 days';
  IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE email_status = 'pending' AND email_send_after <= now()) THEN
    RETURN;
  END IF;
  PERFORM public.mehfil_wake('/api/v1/notifications/send/');
END;
$$;

-- 3. Waking the app: one place that posts to a site route with the Vault secrets.
CREATE OR REPLACE FUNCTION public.mehfil_wake(p_path TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_url TEXT;
  v_secret TEXT;
BEGIN
  SELECT decrypted_secret INTO v_url FROM vault.decrypted_secrets WHERE name = 'mehfil_site_url';
  SELECT decrypted_secret INTO v_secret FROM vault.decrypted_secrets WHERE name = 'mehfil_cron_secret';
  IF v_url IS NOT NULL AND v_secret IS NOT NULL THEN
    PERFORM net.http_post(
      url := rtrim(v_url, '/') || p_path,
      headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret, 'Content-Type', 'application/json'),
      body := '{}'::jsonb);
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'mehfil could not wake %: %', p_path, SQLERRM;
END;
$$;
REVOKE ALL ON FUNCTION public.mehfil_wake(TEXT) FROM PUBLIC, anon, authenticated;

-- 4. Once a day (03:30 IST = 22:00 UTC), the app deletes cover photos no gathering or draft uses.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    EXECUTE $cron$SELECT cron.schedule('mehfil-maintenance', '0 22 * * *', $job$SELECT public.mehfil_wake('/api/v1/maintenance/')$job$)$cron$;
  ELSE
    RAISE NOTICE 'pg_cron is not enabled: enable pg_cron and pg_net, then run this migration again to schedule the daily clean-up.';
  END IF;
END;
$$;

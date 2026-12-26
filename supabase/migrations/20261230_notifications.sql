-- Notifications: an outbox the database fills when requests and gatherings change, read by the
-- in-app bell and sent as email by the app. Safe to run more than once.

-- 1. Email settings on each account
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS email_verification_sent_at TIMESTAMPTZ;
-- Set when an address bounces or its owner marks an email as spam; cleared when the address changes.
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS email_suppressed_at TIMESTAMPTZ;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS email_prefs JSONB NOT NULL
  DEFAULT '{"updates": true, "reminders": true, "hostAlerts": true}'::jsonb;

-- 2. The outbox
CREATE TABLE IF NOT EXISTS public.notifications (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  event_id TEXT REFERENCES public.events(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  -- Shown in the bell. Confirmations of the person's own action are email-only.
  in_app BOOLEAN NOT NULL DEFAULT true,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  email_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (email_status IN ('pending', 'sending', 'sent', 'skipped', 'failed')),
  email_send_after TIMESTAMPTZ NOT NULL DEFAULT now(),
  email_attempts INTEGER NOT NULL DEFAULT 0,
  email_claimed_at TIMESTAMPTZ,
  email_sent_at TIMESTAMPTZ,
  email_error TEXT,
  -- Scheduled notices (reminders, "your gathering is full") are queued at most once.
  dedupe_key TEXT UNIQUE
);
CREATE INDEX IF NOT EXISTS idx_notifications_user_recent ON public.notifications(user_id, created_at DESC) WHERE in_app;
CREATE INDEX IF NOT EXISTS idx_notifications_email_due ON public.notifications(email_send_after) WHERE email_status = 'pending';

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.notifications FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.notifications TO service_role;

-- 3. Queueing
CREATE OR REPLACE FUNCTION public.mehfil_event_facts(p_event public.events)
RETURNS JSONB LANGUAGE sql STABLE SET search_path = public
AS $$
  SELECT jsonb_build_object('eventTitle', p_event.title, 'eventDate', p_event.date, 'eventTime', p_event.time,
    'area', p_event.area, 'city', p_event.city);
$$;

CREATE OR REPLACE FUNCTION public.mehfil_notify(
  p_user_id TEXT, p_event_id TEXT, p_kind TEXT, p_data JSONB,
  p_in_app BOOLEAN DEFAULT true, p_dedupe_key TEXT DEFAULT NULL, p_send_after TIMESTAMPTZ DEFAULT now()
) RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public
AS $$
  INSERT INTO public.notifications (user_id, event_id, kind, data, in_app, dedupe_key, email_send_after)
  VALUES (p_user_id, p_event_id, p_kind, p_data, p_in_app, p_dedupe_key, p_send_after)
  ON CONFLICT (dedupe_key) DO NOTHING;
$$;

-- Every change to a request goes through here, whichever function made it (joining, the host's
-- decision, waitlist promotion, a guest or host cancelling).
CREATE OR REPLACE FUNCTION public.mehfil_queue_request_notice()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_event public.events%ROWTYPE;
  v_old TEXT := CASE WHEN TG_OP = 'UPDATE' THEN OLD.status END;
  v_facts JSONB;
  v_kind TEXT;
  v_taken INTEGER;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
  SELECT * INTO v_event FROM public.events WHERE id = NEW.event_id;
  v_facts := public.mehfil_event_facts(v_event);

  -- To the guest. A cancelled request is news only when the host cancelled the whole gathering.
  v_kind := CASE
    WHEN NEW.status = 'pending' AND v_old = 'waitlisted' THEN 'waitlist_review'
    WHEN NEW.status = 'pending' THEN 'request_received'
    WHEN NEW.status = 'approved' AND v_old = 'waitlisted' THEN 'promoted'
    WHEN NEW.status = 'approved' THEN 'approved'
    WHEN NEW.status = 'waitlisted' THEN 'waitlisted'
    WHEN NEW.status = 'declined' THEN 'declined'
    WHEN NEW.status = 'removed' THEN 'removed'
    WHEN NEW.status = 'cancelled' AND v_event.status = 'cancelled' THEN 'cancelled'
  END;
  IF v_kind IS NOT NULL THEN
    PERFORM public.mehfil_notify(NEW.user_id, NEW.event_id, v_kind, v_facts, v_kind <> 'request_received');
  END IF;

  -- To the host
  IF NEW.status = 'pending' THEN
    -- Requests arriving within ten minutes of each other share one email.
    UPDATE public.notifications
      SET data = jsonb_set(data, '{count}', to_jsonb(coalesce((data->>'count')::int, 1) + 1)), read_at = NULL
      WHERE user_id = v_event.host_id AND event_id = NEW.event_id AND kind = 'host_new_request' AND email_status = 'pending';
    IF NOT FOUND THEN
      PERFORM public.mehfil_notify(v_event.host_id, NEW.event_id, 'host_new_request',
        v_facts || jsonb_build_object('count', 1), true, NULL, now() + interval '10 minutes');
    END IF;
  ELSIF NEW.status = 'cancelled' AND v_old = 'approved' AND v_event.status = 'published' THEN
    PERFORM public.mehfil_notify(v_event.host_id, NEW.event_id, 'host_guest_cancelled',
      v_facts || jsonb_build_object('guestName', (SELECT split_part(name, ' ', 1) FROM public.users WHERE id = NEW.user_id)));
  ELSIF NEW.status = 'approved' THEN
    SELECT count(*) INTO v_taken FROM public.requests WHERE event_id = NEW.event_id AND status = 'approved';
    IF v_taken >= v_event.capacity - 1 THEN
      PERFORM public.mehfil_notify(v_event.host_id, NEW.event_id, 'host_full', v_facts, true, 'host_full:' || NEW.event_id);
    END IF;
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- A notice must never block a booking or a decision.
  RAISE WARNING 'mehfil notification not queued: %', SQLERRM;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS mehfil_request_notice ON public.requests;
CREATE TRIGGER mehfil_request_notice AFTER INSERT OR UPDATE OF status ON public.requests
  FOR EACH ROW EXECUTE FUNCTION public.mehfil_queue_request_notice();

-- 4. Scheduled notices, run every few minutes. Times are IST. Someone who joined in the last two
--    hours is not reminded straight away. p_now exists so the schedule can be tested.
DROP FUNCTION IF EXISTS public.mehfil_queue_reminders();
CREATE OR REPLACE FUNCTION public.mehfil_queue_reminders(p_now TIMESTAMPTZ DEFAULT now())
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMP := p_now AT TIME ZONE 'Asia/Kolkata';
  v_today DATE := (p_now AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  IF v_now::time >= TIME '19:00' THEN
    INSERT INTO public.notifications (user_id, event_id, kind, data, dedupe_key)
    SELECT r.user_id, e.id, 'reminder_eve', public.mehfil_event_facts(e), 'reminder_eve:' || e.id || ':' || r.user_id
    FROM public.events e JOIN public.requests r ON r.event_id = e.id
    WHERE e.status = 'published' AND e.date = v_today + 1 AND r.status = 'approved' AND r.updated_at < p_now - interval '2 hours'
    ON CONFLICT (dedupe_key) DO NOTHING;

    INSERT INTO public.notifications (user_id, event_id, kind, data, dedupe_key)
    SELECT e.host_id, e.id, 'host_summary', public.mehfil_event_facts(e) || jsonb_build_object(
        'confirmed', (SELECT count(*) FROM public.requests r WHERE r.event_id = e.id AND r.status = 'approved'),
        'pending', (SELECT count(*) FROM public.requests r WHERE r.event_id = e.id AND r.status = 'pending')),
      'host_summary:' || e.id
    FROM public.events e WHERE e.status = 'published' AND e.date = v_today + 1
    ON CONFLICT (dedupe_key) DO NOTHING;
  END IF;

  IF v_now::time >= TIME '09:00' THEN
    INSERT INTO public.notifications (user_id, event_id, kind, data, dedupe_key)
    SELECT r.user_id, e.id, 'reminder_day', public.mehfil_event_facts(e), 'reminder_day:' || e.id || ':' || r.user_id
    FROM public.events e JOIN public.requests r ON r.event_id = e.id
    WHERE e.status = 'published' AND e.date = v_today AND e.time::time > v_now::time
      AND r.status = 'approved' AND r.updated_at < p_now - interval '2 hours'
    ON CONFLICT (dedupe_key) DO NOTHING;
  END IF;

  IF v_now::time >= TIME '10:00' THEN
    INSERT INTO public.notifications (user_id, event_id, kind, data, dedupe_key)
    SELECT r.user_id, e.id, 'feedback', public.mehfil_event_facts(e), 'feedback:' || e.id || ':' || r.user_id
    FROM public.events e JOIN public.requests r ON r.event_id = e.id
    WHERE e.status = 'published' AND e.date = v_today - 1 AND r.status = 'approved' AND r.checked_in
    ON CONFLICT (dedupe_key) DO NOTHING;

    INSERT INTO public.notifications (user_id, event_id, kind, data, dedupe_key)
    SELECT e.host_id, e.id, 'host_feedback', public.mehfil_event_facts(e), 'host_feedback:' || e.id
    FROM public.events e
    WHERE e.status = 'published' AND e.date = v_today - 1
      AND EXISTS (SELECT 1 FROM public.requests r WHERE r.event_id = e.id AND r.checked_in)
    ON CONFLICT (dedupe_key) DO NOTHING;
  END IF;
END;
$$;

-- 5. Claiming emails to send. A claim older than ten minutes (a sender that died) is released.
CREATE OR REPLACE FUNCTION public.mehfil_claim_emails(p_limit INTEGER)
RETURNS SETOF public.notifications LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  UPDATE public.notifications SET email_status = 'pending'
    WHERE email_status = 'sending' AND email_claimed_at < now() - interval '10 minutes';
  RETURN QUERY
  UPDATE public.notifications n
    SET email_status = 'sending', email_claimed_at = now(), email_attempts = n.email_attempts + 1
    WHERE n.id IN (
      SELECT id FROM public.notifications
      WHERE email_status = 'pending' AND email_send_after <= now()
      ORDER BY email_send_after LIMIT p_limit FOR UPDATE SKIP LOCKED)
    RETURNING n.*;
END;
$$;

-- 6. The schedule: queue reminders, tidy old notices, and wake the app's sender when emails are
--    due. The sender is woken through pg_net with the site address and secret kept in Vault:
--      select vault.create_secret('https://your-site.example', 'mehfil_site_url');
--      select vault.create_secret('<MEHFIL_CRON_SECRET>', 'mehfil_cron_secret');
CREATE OR REPLACE FUNCTION public.mehfil_run_scheduled()
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_url TEXT;
  v_secret TEXT;
BEGIN
  PERFORM public.mehfil_queue_reminders();
  DELETE FROM public.notifications
    WHERE created_at < now() - interval '120 days' AND email_status IN ('sent', 'skipped', 'failed');
  IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE email_status = 'pending' AND email_send_after <= now()) THEN
    RETURN;
  END IF;
  BEGIN
    SELECT decrypted_secret INTO v_url FROM vault.decrypted_secrets WHERE name = 'mehfil_site_url';
    SELECT decrypted_secret INTO v_secret FROM vault.decrypted_secrets WHERE name = 'mehfil_cron_secret';
    IF v_url IS NOT NULL AND v_secret IS NOT NULL THEN
      PERFORM net.http_post(
        url := rtrim(v_url, '/') || '/api/v1/notifications/send/',
        headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret, 'Content-Type', 'application/json'),
        body := '{}'::jsonb);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'mehfil sender not woken: %', SQLERRM;
  END;
END;
$$;

REVOKE ALL ON FUNCTION public.mehfil_notify(TEXT, TEXT, TEXT, JSONB, BOOLEAN, TEXT, TIMESTAMPTZ),
  public.mehfil_queue_reminders(TIMESTAMPTZ), public.mehfil_claim_emails(INTEGER), public.mehfil_run_scheduled(),
  public.mehfil_event_facts(public.events)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mehfil_claim_emails(INTEGER), public.mehfil_run_scheduled() TO service_role;

-- 7. Every five minutes, when pg_cron is enabled (Database → Extensions → pg_cron and pg_net).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    EXECUTE $cron$SELECT cron.schedule('mehfil-notifications', '*/5 * * * *', 'SELECT public.mehfil_run_scheduled()')$cron$;
  ELSE
    RAISE NOTICE 'pg_cron is not enabled: enable pg_cron and pg_net, then run this migration again to schedule reminders.';
  END IF;
END;
$$;

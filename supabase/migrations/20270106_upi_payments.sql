-- Paying the host by UPI. Money goes straight from guest to host; Mehfil never holds it and can't
-- see the payment, so the record is what the two of them say: the guest gives the 12-digit UPI
-- reference (UTR), the host confirms it arrived. Safe to run more than once.
--
--   due ──guest: I've paid──▶ sent ──host: received──▶ received
--    │                         └──host: not received──▶ due (new deadline)
--    └──deadline passes──▶ expired (seat released, waitlist moves up)
--                            └──reference within 30 min──▶ sent (place still free) or refund_due (place gone)
--   sent/received ──guest leaves 24h+ before, removed, or gathering cancelled──▶ refund_due ──host──▶ refunded
--
-- A guest bringing a friend pays for both seats; the friend's own request carries no payment.

-- 1. The host's UPI ID. Server-only: shown to a guest only once their place is confirmed.
CREATE TABLE IF NOT EXISTS public.host_payment_details (
  user_id TEXT PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  upi_id TEXT NOT NULL CHECK (upi_id ~ '^[A-Za-z0-9._-]{2,200}@[A-Za-z][A-Za-z0-9]{1,64}$'),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.host_payment_details ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.host_payment_details FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.host_payment_details TO service_role;

-- 2. Payment fields on a request. payment_status: NULL (free), 'pay-at-venue' (host has no UPI ID),
--    'due', 'sent', 'received', 'refund_due', 'refunded', 'expired', 'void' (left before paying).
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS payment_amount INTEGER;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS payment_requested_at TIMESTAMPTZ;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS payment_due_at TIMESTAMPTZ;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS payment_ref TEXT;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS payment_sent_at TIMESTAMPTZ;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS payment_received_at TIMESTAMPTZ;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS payment_refunded_at TIMESTAMPTZ;
ALTER TABLE public.requests DROP CONSTRAINT IF EXISTS requests_payment_status_check;
ALTER TABLE public.requests ADD CONSTRAINT requests_payment_status_check CHECK (payment_status IN
  ('pay-at-venue', 'paid', 'due', 'sent', 'received', 'refund_due', 'refunded', 'expired', 'void'));
ALTER TABLE public.requests DROP CONSTRAINT IF EXISTS requests_payment_ref_format;
ALTER TABLE public.requests ADD CONSTRAINT requests_payment_ref_format CHECK (payment_ref ~ '^[0-9]{12}$');
CREATE INDEX IF NOT EXISTS idx_requests_payment_due ON public.requests(payment_due_at)
  WHERE status = 'approved' AND payment_status = 'due';

-- When a gathering starts, as a moment in time.
CREATE OR REPLACE FUNCTION public.mehfil_event_start(p_event public.events)
RETURNS TIMESTAMPTZ LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$ SELECT (p_event.date + p_event.time::time) AT TIME ZONE 'Asia/Kolkata' $$;

-- The deadline to pay from now: 24 hours, but no later than a day before the gathering. Close to
-- the gathering it's 2 hours (and at least an hour before it starts); with under 15 minutes to go
-- there is no deadline and nobody is released.
CREATE OR REPLACE FUNCTION public.mehfil_payment_deadline(p_start TIMESTAMPTZ, p_from TIMESTAMPTZ DEFAULT now())
RETURNS TIMESTAMPTZ LANGUAGE plpgsql STABLE SET search_path = ''
AS $$
DECLARE v_due TIMESTAMPTZ := least(p_from + interval '24 hours', p_start - interval '24 hours');
BEGIN
  IF v_due < p_from + interval '2 hours' THEN v_due := least(p_from + interval '2 hours', p_start - interval '1 hour'); END IF;
  IF v_due < p_from + interval '15 minutes' THEN RETURN NULL; END IF;
  RETURN v_due;
END;
$$;

-- 3. Payment follows the request, whichever function changed it (joining, the host's decision,
--    the waitlist, cancelling, the gathering being cancelled).
CREATE OR REPLACE FUNCTION public.mehfil_payment_state()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_event public.events%ROWTYPE;
  v_start TIMESTAMPTZ;
  v_has_upi BOOLEAN;
BEGIN
  IF NEW.companion_of IS NOT NULL THEN
    NEW.payment_status := NULL; NEW.payment_amount := NULL; NEW.payment_due_at := NULL;
    RETURN NEW;
  END IF;
  SELECT * INTO v_event FROM public.events WHERE id = NEW.event_id;
  IF coalesce(v_event.price_inr, 0) <= 0 THEN RETURN NEW; END IF;
  v_start := public.mehfil_event_start(v_event);

  -- Asking again while the host still owes a refund: the host still has that money.
  IF TG_OP = 'UPDATE' AND OLD.payment_status = 'refund_due' AND NEW.status IN ('pending', 'waitlisted', 'approved')
     AND OLD.status NOT IN ('pending', 'waitlisted', 'approved') THEN
    NEW.payment_status := 'refund_due'; NEW.payment_amount := OLD.payment_amount; NEW.payment_ref := OLD.payment_ref;
    NEW.payment_sent_at := OLD.payment_sent_at; NEW.payment_received_at := OLD.payment_received_at;
  END IF;

  -- A place is confirmed: payment is now due, unless they've already paid.
  IF NEW.status = 'approved' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'approved') THEN
    IF NEW.payment_status = 'refund_due' THEN
      NEW.payment_status := 'received'; NEW.payment_received_at := coalesce(NEW.payment_received_at, now());
      RETURN NEW;
    END IF;
    -- Paid just after the deadline and the place was still free (mehfil_mark_paid).
    IF TG_OP = 'UPDATE' AND OLD.payment_status = 'expired' AND NEW.payment_status = 'sent' THEN RETURN NEW; END IF;
    SELECT true INTO v_has_upi FROM public.host_payment_details WHERE user_id = v_event.host_id;
    IF NOT coalesce(v_has_upi, false) THEN
      NEW.payment_status := 'pay-at-venue'; NEW.payment_amount := v_event.price_inr * NEW.seats;
      RETURN NEW;
    END IF;
    NEW.payment_status := 'due';
    NEW.payment_amount := v_event.price_inr * NEW.seats;
    NEW.payment_requested_at := now();
    NEW.payment_due_at := public.mehfil_payment_deadline(v_start);
    NEW.payment_ref := NULL; NEW.payment_sent_at := NULL; NEW.payment_received_at := NULL; NEW.payment_refunded_at := NULL;
    RETURN NEW;
  END IF;

  -- A +1 joining or leaving before payment changes what's owed.
  IF TG_OP = 'UPDATE' AND NEW.status = 'approved' AND NEW.payment_status IN ('due', 'pay-at-venue')
     AND NEW.seats IS DISTINCT FROM OLD.seats THEN
    NEW.payment_amount := v_event.price_inr * NEW.seats;
  END IF;

  -- Joining asks for nothing until the place is confirmed (older code marked priced requests
  -- "pay-at-venue" from the start, which would tell a waitlisted guest to pay).
  IF NEW.status IN ('pending', 'waitlisted') AND NEW.payment_status = 'pay-at-venue' THEN
    NEW.payment_status := NULL; NEW.payment_amount := NULL;
  END IF;

  -- Leaving a confirmed place.
  IF TG_OP = 'UPDATE' AND OLD.status = 'approved' AND NEW.status <> 'approved' THEN
    IF NEW.payment_status IN ('due', 'pay-at-venue') THEN
      NEW.payment_status := 'void';
    ELSIF NEW.payment_status IN ('sent', 'received') AND (
      NEW.status IN ('removed', 'declined') OR v_event.status = 'cancelled' OR now() <= v_start - interval '24 hours') THEN
      NEW.payment_status := 'refund_due';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS mehfil_payment_state ON public.requests;
CREATE TRIGGER mehfil_payment_state BEFORE INSERT OR UPDATE OF status, seats ON public.requests
  FOR EACH ROW EXECUTE FUNCTION public.mehfil_payment_state();

-- 4. The guest says they've paid, with the UPI reference. They can correct it until the host confirms.
--    Paying right at the deadline: for 30 minutes after a place is released for non-payment, the
--    guest can still give their reference. If the place is still free they get it back (marked
--    sent, for the host to check); if it has gone, or the gathering was cancelled or has started,
--    the host owes them a refund.
CREATE OR REPLACE FUNCTION public.mehfil_mark_paid(p_event_id TEXT, p_user_id TEXT, p_ref TEXT)
RETURNS public.requests LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_event public.events%ROWTYPE;
  v_request public.requests%ROWTYPE;
  v_first BOOLEAN;
  v_facts JSONB;
  v_guest TEXT;
BEGIN
  IF p_ref !~ '^[0-9]{12}$' THEN RAISE EXCEPTION 'Enter the 12-digit UPI reference'; END IF;
  -- Locks in the same order as every other change to a place: the gathering, then the request.
  -- (The notice below needs a share lock on the gathering; taking it after the request's lock
  -- could deadlock with a guest cancelling or joining at the same moment.)
  SELECT * INTO v_event FROM public.events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Event not found'; END IF;
  SELECT * INTO v_request FROM public.requests
    WHERE event_id = p_event_id AND user_id = p_user_id AND companion_of IS NULL FOR UPDATE;
  v_guest := (SELECT split_part(name, ' ', 1) FROM public.users WHERE id = p_user_id);
  v_facts := public.mehfil_event_facts(v_event) || jsonb_build_object('guestName', v_guest,
    'amount', v_request.payment_amount, 'paymentRef', right(p_ref, 4),
    'hostName', (SELECT split_part(name, ' ', 1) FROM public.users WHERE id = v_event.host_id));

  -- Paid at the deadline, but the place was released first.
  IF FOUND AND v_request.status = 'cancelled' AND v_request.payment_status = 'expired'
     AND v_request.payment_due_at IS NOT NULL AND now() <= v_request.payment_due_at + interval '30 minutes' THEN
    IF v_event.status = 'published' AND public.mehfil_event_start(v_event) > now()
       AND public.mehfil_taken(v_event.id) + v_request.seats <= v_event.capacity - 1 THEN
      -- The place is still free: it's theirs again, with a new pass.
      UPDATE public.requests SET status = 'approved', payment_status = 'sent', payment_ref = p_ref, payment_sent_at = now(),
        token = gen_random_uuid()::text,
        ticket_code = 'MF-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
        -- A +1 who hadn't accepted yet gets a new invite link; one who had comes back too.
        friend_token = CASE WHEN seats = 2 AND NOT EXISTS (SELECT 1 FROM public.requests f WHERE f.companion_of = v_request.id)
          THEN replace(gen_random_uuid()::text, '-', '') || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8) END,
        updated_at = now()
        WHERE id = v_request.id RETURNING * INTO v_request;
      UPDATE public.requests SET status = 'approved', token = gen_random_uuid()::text,
        ticket_code = 'MF-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)), updated_at = now()
        WHERE companion_of = v_request.id AND status = 'cancelled' AND NOT checked_in;
      PERFORM public.mehfil_notify(v_event.host_id, v_event.id, 'host_payment_sent', v_facts, true, NULL, now() + interval '10 minutes');
    ELSE
      -- The place has gone (or the gathering was cancelled or has started): the host refunds them.
      UPDATE public.requests SET payment_status = 'refund_due', payment_ref = p_ref, payment_sent_at = now(), updated_at = now()
        WHERE id = v_request.id RETURNING * INTO v_request;
      PERFORM public.mehfil_notify(v_event.host_id, v_event.id, 'host_refund_due', v_facts || jsonb_build_object('latePayment', true));
      PERFORM public.mehfil_notify(p_user_id, v_event.id, 'late_payment_refund', v_facts);
    END IF;
    RETURN v_request;
  END IF;

  IF v_event.status <> 'published' THEN RAISE EXCEPTION 'Event is closed'; END IF;
  IF NOT FOUND OR v_request.status <> 'approved' OR coalesce(v_request.payment_status, '') NOT IN ('due', 'sent') THEN
    RAISE EXCEPTION 'No payment is due for this place';
  END IF;
  v_first := v_request.payment_status = 'due';
  IF NOT v_first AND v_request.payment_ref = p_ref THEN RETURN v_request; END IF;
  UPDATE public.requests SET payment_status = 'sent', payment_ref = p_ref, payment_sent_at = now(), updated_at = now()
    WHERE id = v_request.id RETURNING * INTO v_request;
  PERFORM public.mehfil_notify(v_event.host_id, v_event.id, 'host_payment_sent', v_facts, true, NULL, now() + interval '10 minutes');
  RETURN v_request;
END;
$$;

-- 5. The host settles it: the money arrived, it didn't, or they've sent a refund back.
CREATE OR REPLACE FUNCTION public.mehfil_settle_payment(p_request_id TEXT, p_host_id TEXT, p_action TEXT)
RETURNS public.requests LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_event public.events%ROWTYPE;
  v_request public.requests%ROWTYPE;
  v_facts JSONB;
  v_due TIMESTAMPTZ;
BEGIN
  -- The gathering, then the request: the same lock order as every other change to a place.
  SELECT e.* INTO v_event FROM public.events e JOIN public.requests r ON r.event_id = e.id WHERE r.id = p_request_id
    FOR UPDATE OF e;
  IF NOT FOUND THEN RAISE EXCEPTION 'Reservation not found'; END IF;
  IF v_event.host_id <> p_host_id THEN RAISE EXCEPTION 'Only the host may confirm payments'; END IF;
  SELECT * INTO v_request FROM public.requests WHERE id = p_request_id FOR UPDATE;
  v_facts := public.mehfil_event_facts(v_event) || jsonb_build_object('amount', v_request.payment_amount,
    'hostName', (SELECT split_part(name, ' ', 1) FROM public.users WHERE id = p_host_id));

  IF p_action = 'received' AND v_request.status = 'approved' AND v_request.payment_status IN ('due', 'sent', 'pay-at-venue') THEN
    UPDATE public.requests SET payment_status = 'received', payment_received_at = now(), updated_at = now()
      WHERE id = p_request_id RETURNING * INTO v_request;
    PERFORM public.mehfil_notify(v_request.user_id, v_event.id, 'payment_received', v_facts, true);
  ELSIF p_action = 'not_received' AND v_request.status = 'approved' AND v_request.payment_status = 'sent' THEN
    IF v_event.status <> 'published' THEN RAISE EXCEPTION 'Event is closed'; END IF;
    -- A fresh 12 hours to sort it out, still ending before the gathering.
    v_due := greatest(coalesce(v_request.payment_due_at, now()), now() + interval '12 hours');
    v_due := least(v_due, public.mehfil_event_start(v_event) - interval '1 hour');
    IF v_due < now() + interval '15 minutes' THEN v_due := NULL; END IF;
    UPDATE public.requests SET payment_status = 'due', payment_ref = NULL, payment_sent_at = NULL,
      payment_due_at = v_due, payment_requested_at = now(), updated_at = now()
      WHERE id = p_request_id RETURNING * INTO v_request;
    PERFORM public.mehfil_notify(v_request.user_id, v_event.id, 'payment_not_received',
      v_facts || jsonb_build_object('dueAt', v_due), true);
  ELSIF p_action = 'refunded' AND v_request.payment_status = 'refund_due' THEN
    UPDATE public.requests SET payment_status = 'refunded', payment_refunded_at = now(), updated_at = now()
      WHERE id = p_request_id RETURNING * INTO v_request;
    PERFORM public.mehfil_notify(v_request.user_id, v_event.id, 'refunded', v_facts, true);
  ELSE
    RAISE EXCEPTION 'Invalid payment update';
  END IF;
  RETURN v_request;
END;
$$;

-- 6. Every five minutes: remind guests 6 hours before their deadline, then release unpaid places.
CREATE OR REPLACE FUNCTION public.mehfil_payment_deadlines(p_now TIMESTAMPTZ DEFAULT now())
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_row RECORD;
  v_event public.events%ROWTYPE;
BEGIN
  -- Reminders, once per deadline, only when the guest has had at least 2 hours already.
  FOR v_row IN
    SELECT r.id, r.user_id, r.event_id, r.payment_amount, r.payment_due_at, e AS event
    FROM public.requests r JOIN public.events e ON e.id = r.event_id
    WHERE r.status = 'approved' AND r.payment_status = 'due' AND e.status = 'published'
      AND r.payment_due_at > p_now AND r.payment_due_at <= p_now + interval '6 hours'
      AND r.payment_requested_at <= p_now - interval '2 hours'
  LOOP
    PERFORM public.mehfil_notify(v_row.user_id, v_row.event_id, 'payment_reminder',
      public.mehfil_event_facts(v_row.event) || jsonb_build_object('amount', v_row.payment_amount, 'dueAt', v_row.payment_due_at,
        'hostName', (SELECT split_part(u.name, ' ', 1) FROM public.users u WHERE u.id = (v_row.event).host_id)),
      true, 'payment_reminder:' || v_row.id || ':' || extract(epoch FROM v_row.payment_due_at)::bigint);
  END LOOP;

  -- Releasing places whose deadline has passed. The notices come from the request trigger.
  -- Seats change only under the gathering's lock, taken before the place's (the same order as
  -- joining, cancelling and the host's decisions), so a release and a new booking can't both
  -- count the same free seat, and the two can't deadlock. A gathering busy right now is left for
  -- the next run, 5 minutes later. Each place is its own step: one failure doesn't stop the rest.
  FOR v_row IN
    SELECT r.id, r.event_id
    FROM public.requests r JOIN public.events e ON e.id = r.event_id
    WHERE r.status = 'approved' AND r.payment_status = 'due' AND r.payment_due_at <= p_now
      AND e.status = 'published' AND NOT r.checked_in
    ORDER BY r.event_id, r.payment_due_at
  LOOP
    BEGIN
      SELECT * INTO v_event FROM public.events WHERE id = v_row.event_id AND status = 'published' FOR UPDATE SKIP LOCKED;
      CONTINUE WHEN NOT FOUND;
      -- Re-checked under the lock: a guest who entered their reference meanwhile keeps the place.
      UPDATE public.requests SET status = 'cancelled', payment_status = 'expired', token = gen_random_uuid()::text,
        ticket_code = NULL, friend_token = NULL, updated_at = now()
        WHERE id = v_row.id AND status = 'approved' AND payment_status = 'due' AND payment_due_at <= p_now AND NOT checked_in;
      IF FOUND THEN PERFORM public.mehfil_promote(v_event.id, v_event.join_mode); END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'mehfil could not release unpaid place %: %', v_row.id, SQLERRM;
    END;
  END LOOP;
END;
$$;

-- 7. Notices: what's owed goes with "you're in"; released places and refunds get their own.
CREATE OR REPLACE FUNCTION public.mehfil_queue_request_notice()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_event public.events%ROWTYPE;
  v_old TEXT := CASE WHEN TG_OP = 'UPDATE' THEN OLD.status END;
  v_old_payment TEXT := CASE WHEN TG_OP = 'UPDATE' THEN OLD.payment_status END;
  v_facts JSONB;
  v_kind TEXT;
  v_inviter public.requests%ROWTYPE;
  v_name TEXT;
  v_guest TEXT;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status
     AND NEW.companion_of IS NOT DISTINCT FROM OLD.companion_of THEN RETURN NEW; END IF;
  SELECT * INTO v_event FROM public.events WHERE id = NEW.event_id;
  v_facts := public.mehfil_event_facts(v_event);
  IF NEW.companion_of IS NOT NULL THEN
    SELECT * INTO v_inviter FROM public.requests WHERE id = NEW.companion_of;
    v_facts := v_facts || jsonb_build_object('inviterName', (SELECT split_part(name, ' ', 1) FROM public.users WHERE id = v_inviter.user_id));
  END IF;
  IF NEW.payment_status IN ('due', 'pay-at-venue', 'refund_due', 'expired') THEN
    v_facts := v_facts || jsonb_build_object('amount', NEW.payment_amount, 'dueAt', NEW.payment_due_at,
      'payAtVenue', NEW.payment_status = 'pay-at-venue', 'refundDue', NEW.payment_status = 'refund_due',
      'hostName', (SELECT split_part(name, ' ', 1) FROM public.users WHERE id = v_event.host_id));
  END IF;
  v_guest := (SELECT split_part(name, ' ', 1) FROM public.users WHERE id = NEW.user_id);

  -- A friend has just accepted the invite: tell the guest who invited them.
  IF NEW.companion_of IS NOT NULL AND (TG_OP = 'INSERT' OR OLD.companion_of IS DISTINCT FROM NEW.companion_of) THEN
    PERFORM public.mehfil_notify(v_inviter.user_id, NEW.event_id, 'friend_claimed', v_facts || jsonb_build_object('friendName', v_guest));
  END IF;

  -- To the guest.
  v_kind := CASE
    WHEN NEW.status = 'cancelled' AND v_event.status = 'cancelled' THEN 'cancelled'
    WHEN NEW.status = 'cancelled' AND NEW.payment_status = 'expired' THEN 'payment_expired'
    -- A friend whose place ended because the guest who invited them left or was removed.
    WHEN NEW.companion_of IS NOT NULL AND NEW.status IN ('cancelled', 'removed', 'declined')
      AND v_inviter.status IN ('cancelled', 'removed', 'declined') THEN 'companion_cancelled'
    WHEN NEW.status = 'pending' AND NEW.companion_of IS NOT NULL THEN 'friend_pending'
    WHEN NEW.status = 'pending' AND v_old = 'waitlisted' THEN 'waitlist_review'
    WHEN NEW.status = 'pending' THEN 'request_received'
    WHEN NEW.status = 'approved' AND v_old_payment = 'expired' AND NEW.payment_status = 'sent' THEN 'late_payment_kept'
    WHEN NEW.status = 'approved' AND v_old = 'waitlisted' THEN 'promoted'
    WHEN NEW.status = 'approved' THEN 'approved'
    WHEN NEW.status = 'waitlisted' THEN 'waitlisted'
    WHEN NEW.status = 'declined' THEN 'declined'
    WHEN NEW.status = 'removed' THEN 'removed'
    WHEN NEW.status = 'cancelled' AND NEW.payment_status = 'refund_due' AND v_old = 'approved' THEN 'refund_due'
  END;
  IF v_kind IS NOT NULL THEN
    PERFORM public.mehfil_notify(NEW.user_id, NEW.event_id, v_kind, v_facts, v_kind <> 'request_received');
  END IF;

  -- To the host. Friends never need a decision of their own.
  IF NEW.status = 'pending' AND NEW.companion_of IS NULL THEN
    UPDATE public.notifications
      SET data = jsonb_set(data, '{count}', to_jsonb(coalesce((data->>'count')::int, 1) + 1)), read_at = NULL
      WHERE user_id = v_event.host_id AND event_id = NEW.event_id AND kind = 'host_new_request' AND email_status = 'pending';
    IF NOT FOUND THEN
      PERFORM public.mehfil_notify(v_event.host_id, NEW.event_id, 'host_new_request',
        v_facts || jsonb_build_object('count', 1), true, NULL, now() + interval '10 minutes');
    END IF;
  ELSIF NEW.status = 'cancelled' AND NEW.payment_status = 'expired' AND v_old = 'approved' THEN
    PERFORM public.mehfil_notify(v_event.host_id, NEW.event_id, 'host_payment_expired', v_facts || jsonb_build_object('guestName', v_guest));
  ELSIF NEW.status = 'cancelled' AND v_old = 'approved' AND v_event.status = 'published' THEN
    PERFORM public.mehfil_notify(v_event.host_id, NEW.event_id, 'host_guest_cancelled', v_facts || jsonb_build_object('guestName', v_guest));
  ELSIF NEW.status = 'approved' AND public.mehfil_taken(NEW.event_id) >= v_event.capacity - 1 THEN
    PERFORM public.mehfil_notify(v_event.host_id, NEW.event_id, 'host_full', v_facts, true, 'host_full:' || NEW.event_id);
  END IF;
  -- Whoever ended a paid place, the host is reminded to send the money back.
  IF NEW.payment_status = 'refund_due' AND v_old = 'approved' AND NEW.status <> 'approved' THEN
    PERFORM public.mehfil_notify(v_event.host_id, NEW.event_id, 'host_refund_due', v_facts || jsonb_build_object('guestName', v_guest));
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'mehfil notification not queued: %', SQLERRM;
  RETURN NEW;
END;
$$;

-- 8. The schedule also runs payment deadlines (before the wake-up, so their notices go out now).
CREATE OR REPLACE FUNCTION public.mehfil_run_scheduled()
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  PERFORM public.mehfil_queue_reminders();
  PERFORM public.mehfil_payment_deadlines();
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

REVOKE ALL ON FUNCTION public.mehfil_event_start(public.events), public.mehfil_payment_deadline(TIMESTAMPTZ, TIMESTAMPTZ),
  public.mehfil_payment_state(), public.mehfil_mark_paid(TEXT, TEXT, TEXT), public.mehfil_settle_payment(TEXT, TEXT, TEXT),
  public.mehfil_payment_deadlines(TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mehfil_mark_paid(TEXT, TEXT, TEXT), public.mehfil_settle_payment(TEXT, TEXT, TEXT)
  TO service_role;

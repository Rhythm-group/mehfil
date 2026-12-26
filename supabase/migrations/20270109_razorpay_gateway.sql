-- Payments through Razorpay, into each host's own Razorpay account (Mehfil connects as a Razorpay
-- partner through OAuth and never holds the money). Replaces the direct-UPI reference flow of
-- migrations 17 and 19. Safe to run more than once.
--
-- Per gathering the host picks how guests pay:
--   venue   — at the venue (cash/UPI there); Mehfil only records it if the host marks it.
--   online  — the full price online when the place is confirmed.
--   deposit — half online to confirm the place, the rest at the venue.
-- Online payments are verified by Razorpay (webhook), so "paid" is never self-reported. Refunds are
-- sent back through Razorpay automatically: in full (with the payment fee) when the host cancels or
-- removes the guest, or the ticket amount when the guest gives up their place more than 24 hours
-- ahead.
--
--   due ──Razorpay: paid──▶ received
--    └──deadline passes──▶ expired (place released; a payment that still arrives either gets the
--                           place back if it's free, or is refunded in full)
--   received ──refund owed──▶ refund_due ──sent to Razorpay──▶ refund_pending ──▶ refunded | refund_failed

-- 1. A host's connected Razorpay account. Tokens are encrypted by the app (AES-256-GCM) before they
--    get here; server-only, like the rest of the payment tables.
CREATE TABLE IF NOT EXISTS public.host_gateway_accounts (
  user_id TEXT PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'razorpay' CHECK (provider = 'razorpay'),
  account_id TEXT NOT NULL,
  access_token_enc TEXT NOT NULL,
  refresh_token_enc TEXT NOT NULL,
  public_token TEXT,
  mode TEXT NOT NULL CHECK (mode IN ('test', 'live')),
  expires_at TIMESTAMPTZ NOT NULL,
  refresh_expires_at TIMESTAMPTZ NOT NULL,
  refreshing_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'connected' CHECK (status IN ('connected', 'revoked')),
  connected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uniq_host_gateway_account ON public.host_gateway_accounts(account_id) WHERE status = 'connected';
ALTER TABLE public.host_gateway_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.host_gateway_accounts FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.host_gateway_accounts TO service_role;

-- Webhook deliveries already handled (Razorpay retries, and may deliver twice).
CREATE TABLE IF NOT EXISTS public.gateway_events (
  event_id TEXT PRIMARY KEY,
  event TEXT NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.gateway_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gateway_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.gateway_events TO service_role;

-- 2. How a gathering is paid for.
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS payment_mode TEXT;
ALTER TABLE public.events DROP CONSTRAINT IF EXISTS events_payment_mode_check;
ALTER TABLE public.events ADD CONSTRAINT events_payment_mode_check CHECK (payment_mode IN ('venue', 'online', 'deposit'));
UPDATE public.events SET payment_mode = 'venue' WHERE coalesce(price_inr, 0) > 0 AND payment_mode IS NULL;

-- 3. The online part of a payment on each request.
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS payment_online INTEGER;          -- rupees due online (all, or half)
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS payment_charge_paise INTEGER;    -- what the link charges, fee included
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS payment_fee_paise INTEGER;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS payment_link_id TEXT;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS payment_link_url TEXT;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS payment_link_seq INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS payment_link_claimed_at TIMESTAMPTZ;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS payment_link_cancelled_at TIMESTAMPTZ;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS gateway_account_id TEXT;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS gateway_payment_id TEXT;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS refund_amount_paise INTEGER;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS gateway_refund_id TEXT;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS refund_requested_at TIMESTAMPTZ;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS refund_error TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS uniq_requests_gateway_payment ON public.requests(gateway_payment_id) WHERE gateway_payment_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uniq_requests_payment_link ON public.requests(payment_link_id) WHERE payment_link_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_requests_refund_work ON public.requests(refund_requested_at) WHERE payment_status = 'refund_due' AND gateway_payment_id IS NOT NULL;
ALTER TABLE public.requests DROP CONSTRAINT IF EXISTS requests_payment_status_check;
ALTER TABLE public.requests ADD CONSTRAINT requests_payment_status_check CHECK (payment_status IN
  ('pay-at-venue', 'paid', 'due', 'sent', 'received', 'refund_due', 'refund_pending', 'refunded', 'refund_failed', 'expired', 'void'));

-- The guest's self-reported UPI reference is gone with the direct-UPI flow.
DROP FUNCTION IF EXISTS public.mehfil_mark_paid(TEXT, TEXT, TEXT);
-- Hosts no longer give a UPI ID; payments go to their connected Razorpay account.
DROP TABLE IF EXISTS public.host_payment_details;

-- 4. Payment follows the request (replaces migration 17's version).
CREATE OR REPLACE FUNCTION public.mehfil_payment_state()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_event public.events%ROWTYPE;
  v_start TIMESTAMPTZ;
  v_online BOOLEAN;
  v_host_caused BOOLEAN;
BEGIN
  IF NEW.companion_of IS NOT NULL THEN
    NEW.payment_status := NULL; NEW.payment_amount := NULL; NEW.payment_due_at := NULL; NEW.payment_online := NULL;
    RETURN NEW;
  END IF;
  SELECT * INTO v_event FROM public.events WHERE id = NEW.event_id;
  IF coalesce(v_event.price_inr, 0) <= 0 THEN RETURN NEW; END IF;
  v_start := public.mehfil_event_start(v_event);

  -- Asking again while a refund is still owed: the host still has that money, so it counts as paid.
  IF TG_OP = 'UPDATE' AND OLD.payment_status = 'refund_due' AND NEW.status IN ('pending', 'waitlisted', 'approved')
     AND OLD.status NOT IN ('pending', 'waitlisted', 'approved') THEN
    NEW.payment_status := 'refund_due'; NEW.payment_amount := OLD.payment_amount; NEW.payment_online := OLD.payment_online;
    NEW.gateway_payment_id := OLD.gateway_payment_id; NEW.payment_charge_paise := OLD.payment_charge_paise;
    NEW.payment_received_at := OLD.payment_received_at; NEW.refund_amount_paise := NULL;
  END IF;

  -- A place is confirmed.
  IF NEW.status = 'approved' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'approved') THEN
    IF NEW.payment_status = 'refund_due' THEN
      NEW.payment_status := 'received'; NEW.payment_received_at := coalesce(NEW.payment_received_at, now());
      RETURN NEW;
    END IF;
    -- A late payment that got the place back (mehfil_gateway_paid) keeps its state.
    IF TG_OP = 'UPDATE' AND NEW.payment_status = 'received' AND NEW.gateway_payment_id IS NOT NULL THEN RETURN NEW; END IF;
    NEW.payment_amount := v_event.price_inr * NEW.seats;
    v_online := coalesce(v_event.payment_mode, 'venue') IN ('online', 'deposit')
      AND EXISTS (SELECT 1 FROM public.host_gateway_accounts WHERE user_id = v_event.host_id AND status = 'connected');
    IF NOT v_online THEN
      NEW.payment_status := 'pay-at-venue'; NEW.payment_online := NULL;
      RETURN NEW;
    END IF;
    NEW.payment_status := 'due';
    NEW.payment_online := CASE WHEN v_event.payment_mode = 'deposit' THEN ceil(NEW.payment_amount / 2.0)::int ELSE NEW.payment_amount END;
    NEW.payment_requested_at := now();
    NEW.payment_due_at := public.mehfil_payment_deadline(v_start);
    NEW.payment_received_at := NULL; NEW.gateway_payment_id := NULL; NEW.payment_charge_paise := NULL; NEW.payment_fee_paise := NULL;
    NEW.payment_link_id := NULL; NEW.payment_link_url := NULL; NEW.payment_link_cancelled_at := NULL; NEW.payment_link_claimed_at := NULL;
    NEW.refund_amount_paise := NULL; NEW.gateway_refund_id := NULL; NEW.refund_requested_at := NULL; NEW.refund_error := NULL;
    RETURN NEW;
  END IF;

  -- A +1 joining or leaving before payment changes what's owed (the app replaces the old link).
  IF TG_OP = 'UPDATE' AND NEW.status = 'approved' AND NEW.payment_status IN ('due', 'pay-at-venue')
     AND NEW.seats IS DISTINCT FROM OLD.seats THEN
    NEW.payment_amount := v_event.price_inr * NEW.seats;
    IF NEW.payment_status = 'due' THEN
      NEW.payment_online := CASE WHEN v_event.payment_mode = 'deposit' THEN ceil(NEW.payment_amount / 2.0)::int ELSE NEW.payment_amount END;
    END IF;
  END IF;

  -- Joining asks for nothing until the place is confirmed (mehfil_reserve marks priced requests
  -- "pay-at-venue" from the start).
  IF NEW.status IN ('pending', 'waitlisted') AND NEW.payment_status = 'pay-at-venue' THEN
    NEW.payment_status := NULL; NEW.payment_amount := NULL;
  END IF;

  -- Leaving a confirmed place.
  IF TG_OP = 'UPDATE' AND OLD.status = 'approved' AND NEW.status <> 'approved' THEN
    v_host_caused := NEW.status IN ('removed', 'declined') OR v_event.status = 'cancelled';
    IF NEW.payment_status IN ('due', 'pay-at-venue') THEN
      NEW.payment_status := 'void';
    ELSIF NEW.payment_status IN ('sent', 'received') AND (v_host_caused OR now() <= v_start - interval '24 hours') THEN
      NEW.payment_status := 'refund_due';
      -- Online payments go back through Razorpay: everything when it's the host's doing, the ticket
      -- amount when the guest leaves early (the payment fee isn't returned to the host by Razorpay).
      IF NEW.gateway_payment_id IS NOT NULL THEN
        NEW.refund_amount_paise := CASE WHEN v_host_caused THEN NEW.payment_charge_paise
          ELSE least(NEW.payment_charge_paise, NEW.payment_online * 100) END;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- 5. Razorpay says a payment link was paid. Locks the gathering, then the place (the order every
--    other change uses). Returns what happened, for the app to act on:
--    'paid', 'duplicate', 'restored', 'refund' (place gone: refund in full), 'extra' (already paid:
--    refund this second payment), 'ignored'.
CREATE OR REPLACE FUNCTION public.mehfil_gateway_paid(p_link_id TEXT, p_payment_id TEXT, p_paid_paise INTEGER, p_account_id TEXT)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_event public.events%ROWTYPE;
  v_request public.requests%ROWTYPE;
  v_facts JSONB;
  v_guest TEXT;
BEGIN
  SELECT e.* INTO v_event FROM public.events e JOIN public.requests r ON r.event_id = e.id
    WHERE r.payment_link_id = p_link_id FOR UPDATE OF e;
  IF NOT FOUND THEN RETURN 'ignored'; END IF;
  SELECT * INTO v_request FROM public.requests WHERE payment_link_id = p_link_id FOR UPDATE;
  IF v_request.gateway_account_id IS DISTINCT FROM p_account_id THEN RETURN 'ignored'; END IF;
  IF v_request.gateway_payment_id = p_payment_id THEN RETURN 'duplicate'; END IF;
  IF p_paid_paise < coalesce(v_request.payment_charge_paise, 0) THEN RETURN 'ignored'; END IF;
  IF v_request.gateway_payment_id IS NOT NULL THEN RETURN 'extra'; END IF;

  v_guest := (SELECT split_part(name, ' ', 1) FROM public.users WHERE id = v_request.user_id);
  v_facts := public.mehfil_event_facts(v_event) || jsonb_build_object('guestName', v_guest,
    'amount', v_request.payment_online, 'hostName', (SELECT split_part(name, ' ', 1) FROM public.users WHERE id = v_event.host_id),
    'deposit', v_event.payment_mode = 'deposit', 'restAtVenue', greatest(coalesce(v_request.payment_amount, 0) - coalesce(v_request.payment_online, 0), 0));

  IF v_request.status = 'approved' AND v_request.payment_status = 'due' THEN
    UPDATE public.requests SET payment_status = 'received', gateway_payment_id = p_payment_id, payment_received_at = now(), updated_at = now()
      WHERE id = v_request.id;
    PERFORM public.mehfil_notify(v_request.user_id, v_event.id, 'payment_received', v_facts, true);
    PERFORM public.mehfil_notify(v_event.host_id, v_event.id, 'host_payment_received', v_facts, true, NULL, now() + interval '10 minutes');
    RETURN 'paid';
  END IF;

  -- Paid after the place was released (or the guest left): back in if the place is still free and
  -- the gathering hasn't started; otherwise the whole payment goes back.
  IF v_request.status = 'cancelled' AND v_request.payment_status IN ('expired', 'void')
     AND v_event.status = 'published' AND public.mehfil_event_start(v_event) > now()
     AND public.mehfil_taken(v_event.id) + v_request.seats <= v_event.capacity - 1 THEN
    UPDATE public.requests SET status = 'approved', payment_status = 'received', gateway_payment_id = p_payment_id,
      payment_received_at = now(), token = gen_random_uuid()::text,
      ticket_code = 'MF-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
      friend_token = CASE WHEN seats = 2 AND NOT EXISTS (SELECT 1 FROM public.requests f WHERE f.companion_of = v_request.id)
        THEN replace(gen_random_uuid()::text, '-', '') || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8) END,
      updated_at = now()
      WHERE id = v_request.id;
    UPDATE public.requests SET status = 'approved', token = gen_random_uuid()::text,
      ticket_code = 'MF-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)), updated_at = now()
      WHERE companion_of = v_request.id AND status = 'cancelled' AND NOT checked_in;
    PERFORM public.mehfil_notify(v_event.host_id, v_event.id, 'host_payment_received', v_facts, true, NULL, now() + interval '10 minutes');
    RETURN 'restored';
  END IF;

  UPDATE public.requests SET payment_status = 'refund_due', gateway_payment_id = p_payment_id, payment_received_at = now(),
    refund_amount_paise = p_paid_paise, updated_at = now()
    WHERE id = v_request.id;
  PERFORM public.mehfil_notify(v_request.user_id, v_event.id, 'late_payment_refund', v_facts);
  RETURN 'refund';
END;
$$;

-- 6. Razorpay's answer to a refund Mehfil asked for.
CREATE OR REPLACE FUNCTION public.mehfil_gateway_refund_result(p_refund_id TEXT, p_ok BOOLEAN, p_error TEXT DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_request public.requests%ROWTYPE;
  v_event public.events%ROWTYPE;
  v_facts JSONB;
BEGIN
  SELECT * INTO v_request FROM public.requests WHERE gateway_refund_id = p_refund_id FOR UPDATE;
  IF NOT FOUND OR v_request.payment_status IN ('refunded', 'refund_failed') THEN RETURN; END IF;
  SELECT * INTO v_event FROM public.events WHERE id = v_request.event_id;
  v_facts := public.mehfil_event_facts(v_event) || jsonb_build_object('amountPaise', v_request.refund_amount_paise,
    'amount', round(coalesce(v_request.refund_amount_paise, 0) / 100.0, 2),
    'hostName', (SELECT split_part(name, ' ', 1) FROM public.users WHERE id = v_event.host_id),
    'guestName', (SELECT split_part(name, ' ', 1) FROM public.users WHERE id = v_request.user_id));
  IF p_ok THEN
    UPDATE public.requests SET payment_status = 'refunded', payment_refunded_at = now(), refund_error = NULL, updated_at = now() WHERE id = v_request.id;
    PERFORM public.mehfil_notify(v_request.user_id, v_event.id, 'refunded', v_facts, true);
  ELSE
    UPDATE public.requests SET payment_status = 'refund_failed', refund_error = left(p_error, 300), updated_at = now() WHERE id = v_request.id;
    PERFORM public.mehfil_notify(v_event.host_id, v_event.id, 'host_refund_failed', v_facts, true);
  END IF;
END;
$$;

-- 7. Price cuts follow through to the online part too (replaces migration 19's version).
CREATE OR REPLACE FUNCTION public.mehfil_reprice_payments()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_overpaid INTEGER;
  v_difference INTEGER;
BEGIN
  IF coalesce(NEW.price_inr, 0) >= coalesce(OLD.price_inr, 0) THEN RETURN NEW; END IF;
  IF coalesce(NEW.price_inr, 0) <= 0 THEN
    UPDATE public.requests SET payment_status = 'void', payment_due_at = NULL, updated_at = now()
      WHERE event_id = NEW.id AND companion_of IS NULL AND status = 'approved' AND payment_status IN ('due', 'pay-at-venue');
  ELSE
    UPDATE public.requests SET payment_amount = NEW.price_inr * seats,
      payment_online = CASE WHEN payment_status = 'due' THEN
        CASE WHEN NEW.payment_mode = 'deposit' THEN ceil(NEW.price_inr * seats / 2.0)::int ELSE NEW.price_inr * seats END END,
      updated_at = now()
      WHERE event_id = NEW.id AND companion_of IS NULL AND status = 'approved' AND payment_status IN ('due', 'pay-at-venue');
  END IF;
  SELECT count(*), coalesce(sum(payment_amount - coalesce(NEW.price_inr, 0) * seats), 0)
    INTO v_overpaid, v_difference
    FROM public.requests
    WHERE event_id = NEW.id AND companion_of IS NULL AND status = 'approved' AND payment_status IN ('sent', 'received')
      AND payment_amount > coalesce(NEW.price_inr, 0) * seats;
  IF v_overpaid > 0 THEN
    PERFORM public.mehfil_notify(NEW.host_id, NEW.id, 'host_price_lowered',
      public.mehfil_event_facts(NEW) || jsonb_build_object('count', v_overpaid, 'amount', v_difference));
  END IF;
  RETURN NEW;
END;
$$;

-- 7b. The host's own records: a payment made at the venue, or a refund they sent themselves (a cash
--     payment, or an online one Razorpay couldn't refund). Replaces migration 17's version.
CREATE OR REPLACE FUNCTION public.mehfil_settle_payment(p_request_id TEXT, p_host_id TEXT, p_action TEXT)
RETURNS public.requests LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_event public.events%ROWTYPE;
  v_request public.requests%ROWTYPE;
  v_facts JSONB;
BEGIN
  SELECT e.* INTO v_event FROM public.events e JOIN public.requests r ON r.event_id = e.id WHERE r.id = p_request_id
    FOR UPDATE OF e;
  IF NOT FOUND THEN RAISE EXCEPTION 'Reservation not found'; END IF;
  IF v_event.host_id <> p_host_id THEN RAISE EXCEPTION 'Only the host may confirm payments'; END IF;
  SELECT * INTO v_request FROM public.requests WHERE id = p_request_id FOR UPDATE;
  v_facts := public.mehfil_event_facts(v_event) || jsonb_build_object('amount', v_request.payment_amount,
    'hostName', (SELECT split_part(name, ' ', 1) FROM public.users WHERE id = p_host_id));
  IF p_action = 'received' AND v_request.status = 'approved' AND v_request.payment_status IN ('due', 'pay-at-venue') THEN
    UPDATE public.requests SET payment_status = 'received', payment_received_at = now(), updated_at = now()
      WHERE id = p_request_id RETURNING * INTO v_request;
    PERFORM public.mehfil_notify(v_request.user_id, v_event.id, 'payment_received', v_facts, true);
  ELSIF p_action = 'refunded' AND (
      (v_request.payment_status = 'refund_due' AND v_request.gateway_payment_id IS NULL) OR v_request.payment_status = 'refund_failed') THEN
    UPDATE public.requests SET payment_status = 'refunded', payment_refunded_at = now(), updated_at = now()
      WHERE id = p_request_id RETURNING * INTO v_request;
    PERFORM public.mehfil_notify(v_request.user_id, v_event.id, 'refunded', v_facts, true);
  ELSE
    RAISE EXCEPTION 'Invalid payment update';
  END IF;
  RETURN v_request;
END;
$$;

-- 7c. Editing a gathering saves how guests pay, and keeps it fixed once people have asked to join
--     (replaces migration 14's version).
CREATE OR REPLACE FUNCTION public.mehfil_edit_event(p_event_id TEXT, p_host_id TEXT, p_patch JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_old public.events%ROWTYPE;
  v_new public.events%ROWTYPE;
  v_active INTEGER;
  v_changed TEXT[] := '{}';
  v_told INTEGER := 0;
BEGIN
  SELECT * INTO v_old FROM public.events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Event not found'; END IF;
  IF v_old.host_id <> p_host_id THEN RAISE EXCEPTION 'Only the host may edit'; END IF;
  IF v_old.status <> 'published' OR (v_old.date + v_old.time::time) <= (now() AT TIME ZONE 'Asia/Kolkata') THEN
    RAISE EXCEPTION 'Event is closed';
  END IF;

  v_new := jsonb_populate_record(v_old, p_patch);
  -- What a gathering is and who runs it never change through an edit.
  v_new.id := v_old.id; v_new.host_id := v_old.host_id; v_new.status := v_old.status; v_new.created_at := v_old.created_at;

  SELECT count(*) INTO v_active FROM public.requests
    WHERE event_id = p_event_id AND status IN ('pending', 'approved', 'waitlisted');
  IF v_new.capacity - 1 < public.mehfil_taken(p_event_id) THEN
    RAISE EXCEPTION 'Places can''t go below the guests already confirmed';
  END IF;
  IF v_active > 0 AND coalesce(v_new.price_inr, 0) > coalesce(v_old.price_inr, 0) THEN
    RAISE EXCEPTION 'The price can''t go up once guests have joined';
  END IF;
  IF v_active > 0 AND (v_new.min_age IS DISTINCT FROM v_old.min_age OR v_new.adults_only IS DISTINCT FROM v_old.adults_only
      OR v_new.students_only IS DISTINCT FROM v_old.students_only OR v_new.women_only IS DISTINCT FROM v_old.women_only) THEN
    RAISE EXCEPTION 'Who can join can''t change once guests have joined';
  END IF;
  IF v_active > 0 AND v_new.payment_mode IS DISTINCT FROM v_old.payment_mode THEN
    RAISE EXCEPTION 'How guests pay can''t change once people have asked to join';
  END IF;
  IF v_active > 0 AND v_new.questions IS DISTINCT FROM v_old.questions THEN
    RAISE EXCEPTION 'Questions can''t change once guests have asked to join';
  END IF;
  IF (v_new.date + v_new.time::time) <= (now() AT TIME ZONE 'Asia/Kolkata') THEN
    RAISE EXCEPTION 'Choose an upcoming event time';
  END IF;

  UPDATE public.events SET
    title = v_new.title, category = v_new.category, description = v_new.description, rules = v_new.rules,
    photo_url = v_new.photo_url, meeting_point = v_new.meeting_point, includes = v_new.includes,
    join_mode = v_new.join_mode, friends_welcome = v_new.friends_welcome, questions = v_new.questions,
    date = v_new.date, time = v_new.time, end_time = v_new.end_time,
    city = v_new.city, area = v_new.area, address = v_new.address, latitude = v_new.latitude, longitude = v_new.longitude,
    capacity = v_new.capacity, price_inr = v_new.price_inr, payment_mode = v_new.payment_mode,
    min_age = v_new.min_age, adults_only = v_new.adults_only, students_only = v_new.students_only, women_only = v_new.women_only,
    color = v_new.color, symbol = v_new.symbol
    WHERE id = p_event_id;

  IF (v_new.date, v_new.time, v_new.end_time) IS DISTINCT FROM (v_old.date, v_old.time, v_old.end_time) THEN
    v_changed := v_changed || 'when'::text;
  END IF;
  IF (v_new.city, v_new.area, v_new.address, v_new.latitude, v_new.longitude) IS DISTINCT FROM
     (v_old.city, v_old.area, v_old.address, v_old.latitude, v_old.longitude) THEN
    v_changed := v_changed || 'where'::text;
  END IF;
  IF cardinality(v_changed) > 0 THEN
    INSERT INTO public.notifications (user_id, event_id, kind, data)
    SELECT r.user_id, p_event_id, 'gathering_changed', public.mehfil_event_facts(v_new) || jsonb_build_object(
      'changed', to_jsonb(v_changed),
      'previousDate', v_old.date, 'previousTime', v_old.time, 'previousArea', v_old.area, 'previousCity', v_old.city)
    FROM public.requests r WHERE r.event_id = p_event_id AND r.status IN ('pending', 'approved', 'waitlisted');
    GET DIAGNOSTICS v_told = ROW_COUNT;
  END IF;
  IF v_new.capacity > v_old.capacity THEN PERFORM public.mehfil_promote(p_event_id, v_new.join_mode); END IF;

  RETURN jsonb_build_object('changed', to_jsonb(v_changed), 'told', v_told);
END;
$$;

-- 8. Payment work the app should do now: links to cancel, refunds to send, tokens to refresh.
CREATE OR REPLACE FUNCTION public.mehfil_payment_work_exists()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.requests WHERE payment_link_id IS NOT NULL AND payment_link_cancelled_at IS NULL
                   AND gateway_payment_id IS NULL AND (status <> 'approved' OR payment_status <> 'due'))
      OR EXISTS (SELECT 1 FROM public.requests WHERE payment_status = 'refund_due' AND gateway_payment_id IS NOT NULL
                   AND (refund_requested_at IS NULL OR refund_requested_at < now() - interval '1 hour'))
      OR EXISTS (SELECT 1 FROM public.host_gateway_accounts WHERE status = 'connected' AND expires_at < now() + interval '7 days');
$$;

-- 9. The schedule wakes the payments job when there's work (as it does the email sender).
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
  DELETE FROM public.gateway_events WHERE received_at < now() - interval '30 days';
  DELETE FROM public.verification_sessions WHERE expires_at < now() - interval '1 day';
  IF public.mehfil_payment_work_exists() THEN PERFORM public.mehfil_wake('/api/v1/payments/sync/'); END IF;
  IF EXISTS (SELECT 1 FROM public.notifications WHERE email_status = 'pending' AND email_send_after <= now()) THEN
    PERFORM public.mehfil_wake('/api/v1/notifications/send/');
  END IF;
END;
$$;

-- 10. Notices carry the online amount, so "you're in" can say what to pay now and what at the venue.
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
    v_facts := v_facts || jsonb_build_object('amount', CASE WHEN NEW.payment_status = 'due' THEN NEW.payment_online ELSE NEW.payment_amount END,
      'dueAt', NEW.payment_due_at,
      'payAtVenue', NEW.payment_status = 'pay-at-venue', 'refundDue', NEW.payment_status = 'refund_due',
      'deposit', v_event.payment_mode = 'deposit' AND NEW.payment_status = 'due',
      'restAtVenue', CASE WHEN NEW.payment_status = 'due' THEN greatest(coalesce(NEW.payment_amount, 0) - coalesce(NEW.payment_online, 0), 0) END,
      'hostName', (SELECT split_part(name, ' ', 1) FROM public.users WHERE id = v_event.host_id));
  END IF;
  v_guest := (SELECT split_part(name, ' ', 1) FROM public.users WHERE id = NEW.user_id);

  IF NEW.companion_of IS NOT NULL AND (TG_OP = 'INSERT' OR OLD.companion_of IS DISTINCT FROM NEW.companion_of) THEN
    PERFORM public.mehfil_notify(v_inviter.user_id, NEW.event_id, 'friend_claimed', v_facts || jsonb_build_object('friendName', v_guest));
  END IF;

  v_kind := CASE
    WHEN NEW.status = 'cancelled' AND v_event.status = 'cancelled' THEN 'cancelled'
    WHEN NEW.status = 'cancelled' AND NEW.payment_status = 'expired' THEN 'payment_expired'
    WHEN NEW.companion_of IS NOT NULL AND NEW.status IN ('cancelled', 'removed', 'declined')
      AND v_inviter.status IN ('cancelled', 'removed', 'declined') THEN 'companion_cancelled'
    WHEN NEW.status = 'pending' AND NEW.companion_of IS NOT NULL THEN 'friend_pending'
    WHEN NEW.status = 'pending' AND v_old = 'waitlisted' THEN 'waitlist_review'
    WHEN NEW.status = 'pending' THEN 'request_received'
    WHEN NEW.status = 'approved' AND v_old_payment IN ('expired', 'void') AND NEW.payment_status = 'received' THEN 'late_payment_kept'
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
  -- Refunds of online payments are automatic; the host is told only about cash ones they must send.
  IF NEW.payment_status = 'refund_due' AND v_old = 'approved' AND NEW.status <> 'approved' AND NEW.gateway_payment_id IS NULL THEN
    PERFORM public.mehfil_notify(v_event.host_id, NEW.event_id, 'host_refund_due', v_facts || jsonb_build_object('guestName', v_guest));
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'mehfil notification not queued: %', SQLERRM;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.mehfil_gateway_paid(TEXT, TEXT, INTEGER, TEXT), public.mehfil_gateway_refund_result(TEXT, BOOLEAN, TEXT),
  public.mehfil_payment_work_exists() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mehfil_gateway_paid(TEXT, TEXT, INTEGER, TEXT), public.mehfil_gateway_refund_result(TEXT, BOOLEAN, TEXT),
  public.mehfil_payment_work_exists() TO service_role;

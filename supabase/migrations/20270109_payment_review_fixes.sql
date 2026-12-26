-- Fixes from a review of the UPI payment flow (migration 17). Safe to run more than once.
--  1. A UPI reference (UTR) can only be given for one booking.
--  2. Lowering a gathering's price re-prices places that haven't been paid yet, and tells the host
--     when guests already paid the old price (they're owed the difference). Making it free cancels
--     what's still owed.

-- 1. One booking per UPI reference.
CREATE UNIQUE INDEX IF NOT EXISTS uniq_requests_payment_ref ON public.requests(payment_ref) WHERE payment_ref IS NOT NULL;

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
  -- A UPI reference belongs to one payment. Reusing one from another booking is refused here
  -- (and by the unique index, if two arrive at once).
  IF EXISTS (SELECT 1 FROM public.requests WHERE payment_ref = p_ref AND id IS DISTINCT FROM v_request.id) THEN
    RAISE EXCEPTION 'This UPI reference has already been used';
  END IF;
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

-- 2. Price changes follow through to what guests owe. (Raising the price once guests have joined
--    is already refused by mehfil_edit_event.)
CREATE OR REPLACE FUNCTION public.mehfil_reprice_payments()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_overpaid INTEGER;
  v_difference INTEGER;
BEGIN
  IF coalesce(NEW.price_inr, 0) >= coalesce(OLD.price_inr, 0) THEN RETURN NEW; END IF;
  IF coalesce(NEW.price_inr, 0) <= 0 THEN
    -- Now free: nothing is owed for places not yet paid.
    UPDATE public.requests SET payment_status = 'void', payment_due_at = NULL, updated_at = now()
      WHERE event_id = NEW.id AND companion_of IS NULL AND status = 'approved' AND payment_status IN ('due', 'pay-at-venue');
  ELSE
    UPDATE public.requests SET payment_amount = NEW.price_inr * seats, updated_at = now()
      WHERE event_id = NEW.id AND companion_of IS NULL AND status = 'approved' AND payment_status IN ('due', 'pay-at-venue');
  END IF;
  -- Guests who already paid (or said they did) the old price.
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
DROP TRIGGER IF EXISTS mehfil_reprice_payments ON public.events;
CREATE TRIGGER mehfil_reprice_payments AFTER UPDATE OF price_inr ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.mehfil_reprice_payments();

REVOKE ALL ON FUNCTION public.mehfil_reprice_payments() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mehfil_mark_paid(TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mehfil_mark_paid(TEXT, TEXT, TEXT) TO service_role;

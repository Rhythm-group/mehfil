-- The payment reminder asks for what's due online. For "half online, half at the venue" it named the
-- full price (migration 17 wrote it before deposits existed). It now gives the online half, and what's
-- left to pay at the venue. Everything else is as in migration 17. Safe to run more than once.
CREATE OR REPLACE FUNCTION public.mehfil_payment_deadlines(p_now TIMESTAMPTZ DEFAULT now())
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_row RECORD;
  v_event public.events%ROWTYPE;
BEGIN
  -- Reminders, once per deadline, only when the guest has had at least 2 hours already.
  FOR v_row IN
    SELECT r.id, r.user_id, r.event_id, r.payment_amount, r.payment_online, r.payment_due_at, e AS event
    FROM public.requests r JOIN public.events e ON e.id = r.event_id
    WHERE r.status = 'approved' AND r.payment_status = 'due' AND e.status = 'published'
      AND r.payment_due_at > p_now AND r.payment_due_at <= p_now + interval '6 hours'
      AND r.payment_requested_at <= p_now - interval '2 hours'
  LOOP
    PERFORM public.mehfil_notify(v_row.user_id, v_row.event_id, 'payment_reminder',
      public.mehfil_event_facts(v_row.event) || jsonb_build_object('amount', coalesce(v_row.payment_online, v_row.payment_amount), 'dueAt', v_row.payment_due_at,
        'deposit', (v_row.event).payment_mode = 'deposit',
        'restAtVenue', greatest(coalesce(v_row.payment_amount, 0) - coalesce(v_row.payment_online, v_row.payment_amount, 0), 0),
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
      -- Re-checked under the lock: a guest who paid meanwhile keeps the place.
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

REVOKE ALL ON FUNCTION public.mehfil_payment_deadlines(TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;

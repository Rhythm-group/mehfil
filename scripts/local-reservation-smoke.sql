-- Run only against a disposable local database, after scripts/local-supabase-bootstrap.sql and every migration.
-- The test gatherings start in 5 minutes and end in 30, on today's date (IST): run it before 23:30 IST.
INSERT INTO public.users (id, phone, name, email, verified, host_verified) VALUES
  ('local-host', '9100000001', 'Host', 'host@example.test', true, true),
  ('local-a', '9100000002', 'Guest A', 'a@example.test', true, false),
  ('local-b', '9100000003', 'Guest B', 'b@example.test', true, false),
  ('local-c', '9100000004', 'Guest C', 'c@example.test', true, false);

INSERT INTO public.events
  (id,title,category,area,city,date,time,end_time,capacity,host_id,description,address,join_mode,price_inr)
VALUES
  ('local-open','Open test','Board games','Dighi','Pune',
   (now() AT TIME ZONE 'Asia/Kolkata')::date,
   to_char((now() AT TIME ZONE 'Asia/Kolkata') + interval '5 minutes','HH24:MI'),
   to_char((now() AT TIME ZONE 'Asia/Kolkata') + interval '30 minutes','HH24:MI'),
   2,'local-host','Open test','Private address','open',0),
  ('local-approval','Approval test','Board games','Dighi','Pune',
   (now() AT TIME ZONE 'Asia/Kolkata')::date,
   to_char((now() AT TIME ZONE 'Asia/Kolkata') + interval '5 minutes','HH24:MI'),
   to_char((now() AT TIME ZONE 'Asia/Kolkata') + interval '30 minutes','HH24:MI'),
   2,'local-host','Approval test','Private address','approval',0);

DO $$
DECLARE
  a public.requests;
  b public.requests;
  c public.requests;
  duplicate_scan_failed BOOLEAN := false;
  checked_in_cancel_failed BOOLEAN := false;
BEGIN
  a := public.mehfil_reserve('local-open','local-a','Hello from A');
  IF a.status <> 'approved' THEN RAISE EXCEPTION 'First open seat was not confirmed'; END IF;
  IF (public.mehfil_reserve('local-open','local-a','Hello from A')).id <> a.id THEN
    RAISE EXCEPTION 'Retry duplicated the reservation';
  END IF;
  b := public.mehfil_reserve('local-open','local-b','Hello from B');
  IF b.status <> 'waitlisted' THEN RAISE EXCEPTION 'Second open request was not waitlisted'; END IF;
  PERFORM public.mehfil_cancel('local-open','local-a');
  SELECT * INTO b FROM public.requests WHERE id = b.id;
  IF b.status <> 'approved' THEN RAISE EXCEPTION 'Oldest waitlisted guest was not promoted'; END IF;
  PERFORM public.mehfil_check_in('local-open','local-host',b.token);
  BEGIN
    PERFORM public.mehfil_check_in('local-open','local-host',b.token);
  EXCEPTION WHEN OTHERS THEN duplicate_scan_failed := true;
  END;
  IF NOT duplicate_scan_failed THEN RAISE EXCEPTION 'Pass could be used twice'; END IF;
  BEGIN
    PERFORM public.mehfil_cancel_event('local-open','local-host');
  EXCEPTION WHEN OTHERS THEN
    checked_in_cancel_failed := SQLERRM = 'Checked-in event cannot be cancelled here';
  END;
  IF NOT checked_in_cancel_failed THEN
    RAISE EXCEPTION 'Host cancelled an event after check-in';
  END IF;

  a := public.mehfil_reserve('local-approval','local-a','Hello from A');
  b := public.mehfil_reserve('local-approval','local-b','Hello from B');
  IF a.status <> 'pending' OR b.status <> 'pending' THEN
    RAISE EXCEPTION 'Approval-mode requests must start pending';
  END IF;
  a := public.mehfil_decide(a.id,'local-host','approved');
  b := public.mehfil_decide(b.id,'local-host','approved');
  IF a.status <> 'approved' OR b.status <> 'waitlisted' THEN
    RAISE EXCEPTION 'Host approvals exceeded capacity';
  END IF;
  PERFORM public.mehfil_cancel('local-approval','local-a');
  SELECT * INTO b FROM public.requests WHERE id = b.id;
  IF b.status <> 'pending' THEN RAISE EXCEPTION 'Approval waitlist did not return to host queue'; END IF;
  b := public.mehfil_decide(b.id,'local-host','approved');
  IF b.status <> 'approved' THEN RAISE EXCEPTION 'Promoted guest could not be approved'; END IF;

  BEGIN
    PERFORM public.mehfil_cancel_event('local-approval','local-a');
    RAISE EXCEPTION 'A guest cancelled the host event';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'A guest cancelled the host event' THEN RAISE; END IF;
  END;
  PERFORM public.mehfil_cancel_event('local-approval','local-host');
  IF (SELECT status FROM public.events WHERE id = 'local-approval') <> 'cancelled' OR
     (SELECT count(*) FROM public.requests WHERE event_id = 'local-approval' AND status <> 'cancelled') <> 0 THEN
    RAISE EXCEPTION 'Event cancellation did not close every reservation';
  END IF;
  BEGIN
    PERFORM public.mehfil_reserve('local-approval','local-c','Late request');
    RAISE EXCEPTION 'Cancelled event accepted a reservation';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'Cancelled event accepted a reservation' THEN RAISE; END IF;
  END;
  IF (public.mehfil_cancel_event('local-approval','local-host')).status <> 'cancelled' THEN
    RAISE EXCEPTION 'Repeated event cancellation failed';
  END IF;

  -- Check-in by requestId: host/status/window checks run before reading public.requests.
  INSERT INTO public.users (id, phone, name, email, verified, host_verified)
    VALUES ('local-host2', '9100000005', 'Host 2', 'host2@example.test', true, true);
  INSERT INTO public.events
    (id,title,category,area,city,date,time,end_time,capacity,host_id,description,address,join_mode,price_inr)
  VALUES
    ('local-open-2','Open test 2','Board games','Dighi','Pune',
     (now() AT TIME ZONE 'Asia/Kolkata')::date,
     to_char((now() AT TIME ZONE 'Asia/Kolkata') + interval '5 minutes','HH24:MI'),
     to_char((now() AT TIME ZONE 'Asia/Kolkata') + interval '30 minutes','HH24:MI'),
     3,'local-host2','Open test 2','Private address','open',0);
  c := public.mehfil_reserve('local-open-2','local-c','Hello from C');

  -- Non-host passing a real requestId gets 403 host error (never Invalid pass).
  BEGIN
    PERFORM public.mehfil_check_in_request('local-open-2','local-a',c.id);
    RAISE EXCEPTION 'Non-host checked in a guest by requestId';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'Only the host may check in' THEN
      RAISE EXCEPTION 'Expected host error, got: %', SQLERRM;
    END IF;
  END;
  -- Host of another event passing event 2's requestId gets Invalid pass.
  BEGIN
    PERFORM public.mehfil_check_in_request('local-open','local-host',c.id);
    RAISE EXCEPTION 'Host checked in a request from another event';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'Invalid pass' THEN
      RAISE EXCEPTION 'Expected Invalid pass for cross-event requestId, got: %', SQLERRM;
    END IF;
  END;
  -- Legitimate host succeeds once, and a second attempt is refused.
  PERFORM public.mehfil_check_in_request('local-open-2','local-host2',c.id);
  BEGIN
    PERFORM public.mehfil_check_in_request('local-open-2','local-host2',c.id);
    RAISE EXCEPTION 'requestId check-in allowed twice';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'Pass already used' THEN
      RAISE EXCEPTION 'Expected Pass already used, got: %', SQLERRM;
    END IF;
  END;
  RAISE NOTICE 'Reservation and check-in smoke checks passed';
END;
$$;

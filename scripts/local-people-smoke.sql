-- People checks: follower notices, blocking, attendance and listing facts. Run only against a
-- disposable local database, after scripts/local-supabase-bootstrap.sql and every migration.
INSERT INTO public.users (id, phone, name, email, verified, host_verified, avatar_url) VALUES
  ('p-host', '9300000001', 'Mira Kapoor', 'mira@example.test', true, true, 'https://x.example/storage/v1/object/public/avatars/p-host/a.jpg'),
  ('p-fan', '9300000002', 'Aanya Rao', 'a@example.test', true, false, NULL),
  ('p-blocked', '9300000003', 'Kabir Shah', 'b@example.test', true, false, NULL),
  ('p-blocker', '9300000004', 'Zoya Ali', 'c@example.test', true, false, NULL);

INSERT INTO public.follows (follower_id, host_id) VALUES ('p-fan', 'p-host'), ('p-blocked', 'p-host'), ('p-blocker', 'p-host');
-- The host blocked Kabir; Zoya blocked the host. Neither should hear about new gatherings.
INSERT INTO public.blocks (blocker_id, blocked_id) VALUES ('p-host', 'p-blocked'), ('p-blocker', 'p-host');

CREATE FUNCTION pg_temp.expect(label TEXT, actual BIGINT, expected BIGINT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  IF actual IS DISTINCT FROM expected THEN RAISE EXCEPTION '% : expected %, got %', label, expected, actual; END IF;
END $$;

INSERT INTO public.events (id, title, category, area, city, date, time, end_time, capacity, host_id, description, address)
VALUES ('p-event', 'Sketching in the park', 'Creative', 'Kothrud', 'Pune',
  (now() AT TIME ZONE 'Asia/Kolkata')::date + 3, '17:00', '19:00', 6, 'p-host', 'Bring a pencil.', 'Private address');

DO $$
BEGIN
  PERFORM pg_temp.expect('a follower hears about the new gathering',
    (SELECT count(*) FROM public.notifications WHERE user_id = 'p-fan' AND kind = 'host_new_gathering' AND event_id = 'p-event'), 1);
  PERFORM pg_temp.expect('the notice names the host as listings do',
    (SELECT count(*) FROM public.notifications WHERE user_id = 'p-fan' AND kind = 'host_new_gathering' AND data->>'hostName' = 'Mira K.'), 1);
  PERFORM pg_temp.expect('someone the host blocked does not hear',
    (SELECT count(*) FROM public.notifications WHERE user_id = 'p-blocked' AND kind = 'host_new_gathering'), 0);
  PERFORM pg_temp.expect('someone who blocked the host does not hear',
    (SELECT count(*) FROM public.notifications WHERE user_id = 'p-blocker' AND kind = 'host_new_gathering'), 0);
  PERFORM pg_temp.expect('listing facts carry the host photo',
    (SELECT count(*) FROM public.mehfil_listing_facts(ARRAY['p-event']) WHERE host_avatar LIKE '%/avatars/p-host/%'), 1);
END $$;

-- Attendance counts check-ins only.
INSERT INTO public.events (id, title, category, area, city, date, time, end_time, capacity, host_id, description, address)
VALUES ('p-past', 'Earlier gathering', 'Creative', 'Kothrud', 'Pune', (now() AT TIME ZONE 'Asia/Kolkata')::date - 5, '17:00', '19:00', 6, 'p-host', 'Done.', 'Private address');
INSERT INTO public.requests (event_id, user_id, note, status, token, checked_in) VALUES
  ('p-past', 'p-fan', 'Hi', 'approved', 'tok-fan', true),
  ('p-past', 'p-blocker', 'Hi', 'approved', 'tok-blocker', false);
DO $$
BEGIN
  PERFORM pg_temp.expect('a checked-in guest attended once',
    (SELECT attended FROM public.mehfil_attended(ARRAY['p-fan', 'p-blocker']) WHERE user_id = 'p-fan'), 1);
  PERFORM pg_temp.expect('a guest who was not checked in has no attendance',
    (SELECT count(*) FROM public.mehfil_attended(ARRAY['p-blocker'])), 0);
END $$;

-- Profile limits are enforced by the database too.
DO $$
DECLARE refused BOOLEAN := false;
BEGIN
  BEGIN UPDATE public.users SET bio = repeat('x', 161) WHERE id = 'p-fan'; EXCEPTION WHEN check_violation THEN refused := true; END;
  IF NOT refused THEN RAISE EXCEPTION 'a 161-character bio was accepted'; END IF;
  refused := false;
  BEGIN UPDATE public.users SET interests = ARRAY['a','b','c','d','e','f'] WHERE id = 'p-fan'; EXCEPTION WHEN check_violation THEN refused := true; END;
  IF NOT refused THEN RAISE EXCEPTION 'six interests were accepted'; END IF;
END $$;

SELECT 'people smoke: ok' AS result;

-- Social profiles: usernames in each network's format only (the app builds the links).
DO $$
BEGIN
  INSERT INTO public.users (id, phone, name, email, verified) VALUES ('soc-1', '9720000001', 'Social Person', 'soc@example.test', true);
  UPDATE public.users SET social_instagram = 'aman.v', social_snapchat = 'aman-v1', social_linkedin = 'aman-vaibhav', social_x = 'aman_v' WHERE id = 'soc-1';
  BEGIN UPDATE public.users SET social_instagram = 'https://evil.example' WHERE id = 'soc-1'; RAISE EXCEPTION 'a link was stored as an Instagram username';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN UPDATE public.users SET social_x = 'this_is_way_too_long' WHERE id = 'soc-1'; RAISE EXCEPTION 'an over-long X username was stored';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN UPDATE public.users SET social_instagram = 'aman..v' WHERE id = 'soc-1'; RAISE EXCEPTION 'a malformed Instagram username was stored';
  EXCEPTION WHEN check_violation THEN NULL; END;
  RAISE NOTICE 'socials smoke: all checks passed';
END $$;

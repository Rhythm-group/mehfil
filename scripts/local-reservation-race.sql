-- Run only against a disposable local database, after scripts/local-supabase-bootstrap.sql and every migration.
INSERT INTO public.users (id, phone, name, email, verified)
SELECT 'local-race-' || n, '92' || lpad(n::text, 8, '0'),
  'Race guest ' || n, 'race-' || n || '@example.test', true
FROM generate_series(1, 100) AS n;

INSERT INTO public.events
  (id,title,category,area,city,date,time,end_time,capacity,host_id,description,address,join_mode,price_inr)
VALUES
  ('local-race','Last seat race','Board games','Dighi','Pune',
   (now() AT TIME ZONE 'Asia/Kolkata')::date,
   to_char((now() AT TIME ZONE 'Asia/Kolkata') + interval '1 hour','HH24:MI'),
   to_char((now() AT TIME ZONE 'Asia/Kolkata') + interval '2 hours','HH24:MI'),
   2,'local-host','Concurrent reservation test','Private address','open',0);

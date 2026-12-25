-- Minimal Supabase objects for checking migrations with a local PostgreSQL.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULL::uuid $$;
CREATE PUBLICATION supabase_realtime;

-- Storage: cover photo bucket rows (migration 5).
CREATE SCHEMA storage;
CREATE TABLE storage.buckets (id TEXT PRIMARY KEY, name TEXT NOT NULL, public BOOLEAN, file_size_limit BIGINT, allowed_mime_types TEXT[]);

-- Realtime: private room channels (migration 7). Broadcasts are recorded so tests can read them.
CREATE SCHEMA realtime;
CREATE TABLE realtime.messages (topic TEXT, extension TEXT, event TEXT, payload JSONB, private BOOLEAN, inserted_at TIMESTAMPTZ DEFAULT now());
ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION realtime.topic() RETURNS TEXT LANGUAGE sql STABLE AS $$ SELECT current_setting('realtime.topic', true) $$;
CREATE FUNCTION realtime.send(payload JSONB, event TEXT, topic TEXT, private BOOLEAN DEFAULT true) RETURNS VOID LANGUAGE sql
  AS $$ INSERT INTO realtime.messages (topic, extension, event, payload, private) VALUES (topic, 'broadcast', event, payload, private) $$;

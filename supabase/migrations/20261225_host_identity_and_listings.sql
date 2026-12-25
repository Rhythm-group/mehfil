-- Apply after 20261201_categories_grievances.sql. Safe to run more than once.

-- ---------------------------------------------------------------------------
-- Host identity verification (Aadhaar through DigiLocker)
-- Stores the verified name, a masked Aadhaar number and a keyed hash of the
-- provider's stable account id. Never the full Aadhaar number or the document.
-- ---------------------------------------------------------------------------
ALTER TABLE public.host_verifications ADD COLUMN IF NOT EXISTS provider TEXT NOT NULL DEFAULT 'digilocker';
CREATE UNIQUE INDEX IF NOT EXISTS host_verifications_one_per_user ON public.host_verifications(user_id);
-- One verified identity can back only one Mehfil host account.
CREATE UNIQUE INDEX IF NOT EXISTS host_verifications_one_account_per_identity ON public.host_verifications(id_hash);

-- Short-lived, single-use state for the redirect to DigiLocker and back.
CREATE TABLE IF NOT EXISTS public.verification_sessions (
  state TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  code_verifier TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS verification_sessions_user_idx ON public.verification_sessions(user_id, created_at DESC);
ALTER TABLE public.verification_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.verification_sessions FROM anon, authenticated;
GRANT ALL ON public.verification_sessions TO service_role;

-- ---------------------------------------------------------------------------
-- Richer listings
-- ---------------------------------------------------------------------------
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS meeting_point TEXT;
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS questions JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS answers JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Unfinished listings a host can come back to. Kept apart from events because
-- a draft may be missing fields that published events require.
CREATE TABLE IF NOT EXISTS public.event_drafts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  host_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS event_drafts_host_idx ON public.event_drafts(host_id, updated_at DESC);
ALTER TABLE public.event_drafts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.event_drafts FROM anon, authenticated;
GRANT ALL ON public.event_drafts TO service_role;

-- 20261201 created the grievances queue without granting the server role access, so complaint
-- submissions failed with "permission denied". Grant it here for databases that already ran 20261201.
GRANT ALL ON public.grievances TO service_role;

-- Cover photos: public read, written only by the server with the service role.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('event-covers', 'event-covers', true, 2097152, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Priced events are allowed; the price is paid to the host at the venue.
-- Same as the 20261123 function except: no paid-event rejection, and requests
-- for priced events are marked 'pay-at-venue'.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mehfil_reserve(
  p_event_id TEXT, p_user_id TEXT, p_note TEXT
) RETURNS public.requests
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_event public.events%ROWTYPE;
  v_request public.requests%ROWTYPE;
  v_taken INTEGER;
  v_status TEXT;
  v_payment TEXT;
BEGIN
  IF length(trim(p_note)) < 1 OR length(p_note) > 1000 THEN
    RAISE EXCEPTION 'Invalid note';
  END IF;
  SELECT * INTO v_event FROM public.events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Event not found'; END IF;
  IF v_event.status <> 'published' OR
     (v_event.date + v_event.time::time) <= (now() AT TIME ZONE 'Asia/Kolkata') THEN
    RAISE EXCEPTION 'Event is closed';
  END IF;
  IF v_event.host_id = p_user_id THEN RAISE EXCEPTION 'Host cannot reserve own event'; END IF;
  v_payment := CASE WHEN coalesce(v_event.price_inr, 0) > 0 THEN 'pay-at-venue' ELSE NULL END;

  SELECT * INTO v_request FROM public.requests
    WHERE event_id = p_event_id AND user_id = p_user_id FOR UPDATE;
  IF FOUND AND v_request.status <> 'cancelled' THEN RETURN v_request; END IF;

  SELECT count(*) INTO v_taken FROM public.requests
    WHERE event_id = p_event_id AND status = 'approved';
  IF v_taken >= v_event.capacity - 1 THEN
    v_status := 'waitlisted';
  ELSIF v_event.join_mode = 'approval' THEN
    v_status := 'pending';
  ELSE
    v_status := 'approved';
  END IF;

  IF v_request.id IS NOT NULL THEN
    UPDATE public.requests SET note = trim(p_note), status = v_status,
      token = gen_random_uuid()::text,
      ticket_code = 'MF-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
      checked_in = false, checked_in_at = NULL, payment_status = v_payment,
      created_at = now(), updated_at = now()
      WHERE id = v_request.id RETURNING * INTO v_request;
  ELSE
    INSERT INTO public.requests
      (event_id, user_id, note, status, token, ticket_code, payment_status)
    VALUES
      (p_event_id, p_user_id, trim(p_note), v_status,
       gen_random_uuid()::text, 'MF-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)), v_payment)
    RETURNING * INTO v_request;
  END IF;
  RETURN v_request;
END;
$$;

REVOKE ALL ON FUNCTION public.mehfil_reserve(TEXT,TEXT,TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mehfil_reserve(TEXT,TEXT,TEXT) TO service_role;
